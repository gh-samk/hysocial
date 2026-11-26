import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { FileStore } from "@tus/file-store";
import { EVENTS, Server } from "@tus/server";
import type { Env } from "@hysocial/config";
import { job, media, mediaTypes, type Db } from "@hysocial/db";
import { publicId, assertTransition } from "./media/domain.ts";
import { csrfValid, currentSession, type SessionEnv } from "./session.ts";

export type UploadsEnv = SessionEnv & Pick<Env, "APP_URL" | "DATA_DIR" | "MAX_UPLOAD_MB">;

export const UPLOAD_PATH = "/api/uploads";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const METHODS = new Set(["OPTIONS", "POST", "HEAD", "PATCH", "DELETE"]); // GET würde FileStore.read freigeben
const fail = (status_code: number, body: string) => ({ status_code, body: `${body}\n` });

/** Pfad der noch nicht verarbeiteten Datei; der Worker holt sie von hier (zusammen mit <id>.json). */
export const uploadDir = (env: Pick<Env, "DATA_DIR">) => join(env.DATA_DIR, "tmp", "uploads");

/** Anzeigename aus dem Dateinamen: nur Text für den Titel, nie ein Pfad. */
export const titleFrom = (filename: string) =>
  filename
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[/\\]/g, "")
    .replace(/^\.+/, "")
    .replace(/\.[^.]{1,8}$/, "")
    .trim()
    .slice(0, 200);

export function uploadRoutes(env: UploadsEnv, db: Db) {
  const origin = new URL(env.APP_URL).origin;
  const maxBytes = env.MAX_UPLOAD_MB * 1024 * 1024;
  mkdirSync(uploadDir(env), { recursive: true });

  const tus = new Server({
    path: UPLOAD_PATH,
    datastore: new FileStore({ directory: uploadDir(env) }),
    maxSize: maxBytes,
    allowedOrigins: [origin],
    allowedHeaders: ["x-csrf-token"],
    namingFunction: () => randomUUID(), // Upload-ID = media.id, nie vom Client
    getFileIdFromRequest: (_req, last) => (last && UUID.test(last) ? last : undefined),
    generateUrl: (_req, { path, id }) => `${origin}${path}/${id}`,
    disableTerminationForFinishedUploads: true,
    async onIncomingRequest(req, id) {
      if (req.method === "POST") return;
      const m = db.select({ status: media.status }).from(media).where(eq(media.id, id)).get();
      if (m?.status !== "uploading") throw fail(404, "Not found");
    },
    async onUploadCreate(_req, upload) {
      const type = upload.metadata?.type;
      const filename = upload.metadata?.filename;
      if (!mediaTypes.some((t) => t === type)) throw fail(400, "invalid_metadata");
      if (typeof filename !== "string" || filename.length > 255)
        throw fail(400, "invalid_metadata");
      if (!upload.size || upload.size > maxBytes) throw fail(400, "invalid_length");
      return {};
    },
    async onUploadFinish(_req, upload) {
      db.transaction((tx) => {
        const m = tx.select().from(media).where(eq(media.id, upload.id)).get();
        if (!m) throw fail(404, "Not found");
        assertTransition(m.status, "processing");
        const now = new Date();
        tx.update(media)
          .set({ status: "processing", updatedAt: now })
          .where(eq(media.id, m.id))
          .run();
        tx.insert(job)
          .values({
            id: randomUUID(),
            ownerId: m.ownerId,
            mediaId: m.id,
            kind: "process",
            runAfter: now,
            createdAt: now,
          })
          .run();
      });
      return {};
    },
  });

  // Zeile direkt nach dem Anlegen der Datei (synchron, vor der Antwort an den Client).
  tus.on(EVENTS.POST_CREATE, (req, upload) => {
    const s = (req as unknown as { ownerId: string }).ownerId;
    const now = new Date();
    db.insert(media)
      .values({
        id: upload.id,
        ownerId: s,
        publicId: publicId(),
        type: upload.metadata?.type as (typeof mediaTypes)[number],
        title: titleFrom(upload.metadata?.filename ?? ""),
        sizeBytes: upload.size,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  });
  tus.on(EVENTS.POST_TERMINATE, (_req, _res, id) => {
    db.delete(media)
      .where(and(eq(media.id, id), eq(media.status, "uploading")))
      .run();
  });

  const r = new Hono();
  r.all(
    "*",
    // Ersetzt das 64-KB-Limit von /api/*: eine Anfrage darf höchstens die erlaubte Dateigröße tragen.
    bodyLimit({ maxSize: maxBytes, onError: (c) => c.json({ error: "too_large" }, 413) }),
    async (c) => {
      const s = currentSession(c, db, env);
      if (!s) return c.json({ error: "unauthorized" }, 401);
      if (c.req.method !== "OPTIONS" && !csrfValid(c, env, s.id))
        return c.json({ error: "csrf" }, 403);
      if (!METHODS.has(c.req.method)) return c.json({ error: "not_found" }, 404);
      return tus.handleWeb(withOwner(c.req.raw, s.ownerId));
    },
  );
  return r;
}

/** tus reicht das Request-Objekt an seine Hooks durch; so erfährt POST_CREATE den Besitzer der Session. */
function withOwner(req: Request, ownerId: string): Request {
  return Object.assign(req, { ownerId });
}
