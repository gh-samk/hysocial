import { randomBytes } from "node:crypto";
import type { ReadableStream as WebStream } from "node:stream/web";
import { Readable } from "node:stream";
import { Hono, type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { ArchiveError } from "@hysocial/archive";
import type { Env } from "@hysocial/config";
import type { Db } from "@hysocial/db";
import type { Storage } from "@hysocial/storage";
import { claim } from "../http.ts";
import type { createReauth, AuthVars } from "../reauth.ts";
import { csrfValid, currentSession, type SessionEnv } from "../session.ts";
import type { UploadsEnv } from "../uploads.ts";
import { exportArchive, missingOriginal } from "./export.ts";
import { importArchive, SpaceError } from "./import.ts";

export type OpsEnv = SessionEnv &
  Pick<UploadsEnv, "DATA_DIR" | "MAX_UPLOAD_MB"> &
  Partial<Pick<Env, "MAX_IMPORT_MB">>;

export const IMPORT_PATH = "/api/import";
const TICKET_MS = 60_000;
const TICKETS_PER_HOUR = 5;
const MB = 1024 * 1024;
// Tar-Köpfe, Padding, Manifest und README kommen zur Nutzlast hinzu; das genaue Limit erzwingt der Reader.
const BODY_OVERHEAD = 256 * MB;
const NO_STORE = { "cache-control": "no-store" };
/** Längste Haltedauer der Export- und Import-Sperre; danach ist sie auch ohne sauberes Ende wieder frei. */
export const LOCK_MAX_MS = 6 * 3600_000;

/** Sperre mit Ablaufzeit; take() liefert die Freigabe, die nur die eigene (noch nicht abgelaufene) Sperre löst. */
function createLock() {
  let until = 0;
  return {
    held: () => Date.now() < until,
    take: () => {
      const mine = Date.now() + LOCK_MAX_MS;
      until = mine;
      return () => {
        if (until === mine) until = 0;
      };
    },
  };
}

/** Body als Bytestrom, der bei Abbruch des Clients den Reader abbricht (statt ewig auf Daten zu warten). */
async function* readBody(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = body.getReader();
  const abort = () => void reader.cancel().catch(() => undefined);
  if (signal.aborted) abort();
  signal.addEventListener("abort", abort, { once: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return;
      yield value;
    }
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

const detail = (e: Error) => e.message.slice(0, 300);

/** Export (Ticket + Download) und Import. Re-Auth kommt vom gemeinsamen Gate aus app.ts (Passwort im Header). */
export function opsRoutes(
  env: OpsEnv,
  db: Db,
  storage: Storage,
  reauth: ReturnType<typeof createReauth>,
  appVersion: string,
) {
  const r = new Hono<AuthVars>();
  const tickets = new Map<string, { sessionId: string; exp: number }>(); // shortcut: Prozessspeicher, ein Prozess
  const exporting = createLock();
  const importing = createLock();

  const authed = createMiddleware<AuthVars>(async (c, next) => {
    const s = currentSession(c, db, env);
    if (!s) return c.json({ error: "unauthorized" }, 401);
    if (c.req.method !== "GET" && !csrfValid(c, env, s.id)) return c.json({ error: "csrf" }, 403);
    c.set("ownerId", s.ownerId);
    c.set("sessionId", s.id);
    await next();
  });
  // Header tragen nur Latin-1: der Client sendet das Passwort UTF-8-percent-kodiert. Ungültige Kodierung = 403, nie 500.
  const gate = (c: Context<AuthVars>) => {
    const raw = c.req.header("x-reauth-password");
    let p: string | undefined;
    try {
      p = raw ? decodeURIComponent(raw) : undefined;
    } catch {
      return c.json({ error: "reauth" }, 403);
    }
    return reauth(c, p && p.length <= 256 ? p : undefined);
  };

  r.post("/export/ticket", authed, async (c) => {
    const refused = await gate(c);
    if (refused) return refused;
    const limited = claim(c, db, [["export:ticket", TICKETS_PER_HOUR]], 3600_000);
    if (limited) return limited;
    const now = Date.now();
    for (const [t, v] of tickets) if (v.exp <= now) tickets.delete(t);
    const ticket = randomBytes(32).toString("base64url");
    tickets.set(ticket, { sessionId: c.get("sessionId"), exp: now + TICKET_MS });
    return c.json({ ticket }, 200, NO_STORE);
  });

  r.get("/export/download", authed, async (c) => {
    const ticket = c.req.query("ticket") ?? "";
    const t = tickets.get(ticket);
    if (!t || t.exp <= Date.now() || t.sessionId !== c.get("sessionId")) {
      tickets.delete(ticket);
      return c.json({ error: "not_found" }, 404, NO_STORE);
    }
    if (exporting.held())
      return c.json({ error: "busy" }, 429, { ...NO_STORE, "Retry-After": "5" });
    tickets.delete(ticket);
    // Fehlt ein Original, brach der Strom sonst mitten in der Datei ab; das Ticket ist verbraucht, ein neues Ticket nach der Reparatur.
    const missing = await missingOriginal(db, storage);
    if (missing) return c.json({ error: "missing_original", publicId: missing }, 409, NO_STORE);
    const release = exporting.take();
    const stream = Readable.from(exportArchive(db, storage, appVersion));
    stream.once("close", release); // auch bei Abbruch des Clients
    const signal = c.req.raw.signal;
    if (signal.aborted) stream.destroy();
    else signal.addEventListener("abort", () => stream.destroy(), { once: true });
    return new Response(Readable.toWeb(stream) as WebStream as ReadableStream, {
      headers: {
        "content-type": "application/x-tar",
        "content-disposition": `attachment; filename="hysocial-export-${new Date().toISOString().slice(0, 10)}.tar"`,
        ...NO_STORE,
      },
    });
  });

  r.post("/import", authed, async (c) => {
    // Re-Auth vor dem Lesen des Bodys: ein großer Upload beginnt gar nicht erst.
    const refused = await gate(c);
    if (refused) return refused;
    if (importing.held())
      return c.json({ error: "busy" }, 429, { ...NO_STORE, "Retry-After": "5" });
    const maxTotalBytes = (env.MAX_IMPORT_MB ?? 20_480) * MB;
    const length = Number(c.req.header("content-length") ?? 0);
    if (length > maxTotalBytes + BODY_OVERHEAD)
      return c.json({ error: "too_large" }, 413, NO_STORE);
    const body = c.req.raw.body;
    if (!body)
      return c.json({ error: "invalid", code: "format", detail: "Leerer Body" }, 400, NO_STORE);
    const release = importing.take();
    try {
      const report = await importArchive(readBody(body, c.req.raw.signal), {
        db,
        ownerId: c.get("ownerId"),
        dataDir: env.DATA_DIR,
        maxFileBytes: env.MAX_UPLOAD_MB * MB,
        maxTotalBytes,
        applySettings: c.req.query("settings") === "1",
      });
      return c.json(report, 201, NO_STORE);
    } catch (e) {
      if (e instanceof SpaceError) return c.json({ error: "space" }, 507, NO_STORE);
      if (!(e instanceof ArchiveError)) throw e;
      if (e.code === "version") return c.json({ error: "unsupported_version" }, 422, NO_STORE);
      if (e.code === "limit")
        return c.json({ error: "too_large", detail: detail(e) }, 413, NO_STORE);
      return c.json({ error: "invalid", code: e.code, detail: detail(e) }, 400, NO_STORE);
    } finally {
      release();
    }
  });

  return r;
}
