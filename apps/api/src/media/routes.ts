import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { and, desc, eq, inArray, lt, or, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { Env } from "@hysocial/config";
import { job, media, mediaFile, mediaStatuses, mediaTypes, mediaVisibilities } from "@hysocial/db";
import type { Db } from "@hysocial/db";
import type { Storage } from "@hysocial/storage";
import { clientIp } from "../client-ip.ts";
import { bad, claim, guard, parse } from "../http.ts";
import { hashSecret, verifySecret } from "../password.ts";
import { clearFailures, recordFailure } from "../rate-limit.ts";
import { csrfValid, currentSession, type SessionEnv } from "../session.ts";
import { assertTransition, canView, PUBLIC_ID } from "./domain.ts";
import { signFile, signUnlock, UNLOCK_TTL_SEC, verifyUnlock } from "./signing.ts";
import { uploadDir } from "../uploads.ts";

export type MediaRoutesEnv = SessionEnv & Pick<Env, "APP_URL" | "DATA_DIR">;

type Media = typeof media.$inferSelect;
type Vars = { Variables: { ownerId: string } };

const PAGE = 24;
const UNLOCK_IP_MAX = 5; // Fehlversuche je IP + Medium (Fenster siehe rate-limit.ts)
const UNLOCK_MEDIA_MAX = 50; // Fehlversuche je Medium über alle IPs
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PREVIEW = ["thumb", "poster", "cover"] as const;

const encodeCursor = (m: Pick<Media, "createdAt" | "id">) =>
  Buffer.from(`${m.createdAt.getTime()}_${m.id}`).toString("base64url");
function decodeCursor(s: string) {
  const m = /^(\d{1,15})_([0-9a-f-]{36})$/.exec(Buffer.from(s, "base64url").toString());
  return m && UUID.test(m[2]!) ? { at: new Date(Number(m[1])), id: m[2]! } : null;
}

const patchBody = z.strictObject({
  title: z.string().trim().max(200).optional(),
  description: z.string().trim().max(5000).optional(),
  visibility: z.enum(mediaVisibilities).optional(),
  password: z.string().min(8).max(256).optional(),
});

export function mediaRoutes(env: MediaRoutesEnv, db: Db, storage: Storage) {
  const r = new Hono<Vars>();
  const base = new URL(env.APP_URL).origin; // Links nie aus dem Host-Header
  const unlockCookie = (pid: string) => `${env.COOKIE_SECURE ? "__Host-" : ""}unlock-${pid}`;
  const notFound = (c: Context) =>
    c.json({ error: "not_found" }, 404, { "cache-control": "no-store" });

  const authed = createMiddleware<Vars>(async (c, next) => {
    const s = currentSession(c, db, env);
    if (!s) return c.json({ error: "unauthorized" }, 401);
    if (c.req.method !== "GET" && !csrfValid(c, env, s.id)) return c.json({ error: "csrf" }, 403);
    c.set("ownerId", s.ownerId);
    await next();
  });

  const fileUrl = (pid: string, variant: string, signed: boolean) => {
    const url = `${base}/api/files/${pid}/${variant}`;
    if (!signed) return url;
    const q = signFile(env, pid, variant, Date.now());
    return `${url}?exp=${q.exp}&sig=${q.sig}`;
  };
  /** Das Original (mit Metadaten) nur für die Verwaltung, nie in öffentlichen Antworten. */
  const filesOf = (m: Media, withOriginal: boolean) =>
    db
      .select()
      .from(mediaFile)
      .where(eq(mediaFile.mediaId, m.id))
      .all()
      .filter((f) => withOriginal || f.variant !== "original")
      .map((f) => ({
        variant: f.variant,
        mime: f.mime,
        sizeBytes: f.sizeBytes,
        width: f.width,
        height: f.height,
        url: fileUrl(m.publicId, f.variant, true),
      }));

  /** Je Medium eine Vorschau-URL (thumb vor poster vor cover); die Datei-Route prüft die Rechte erneut. */
  function previews(rows: Media[]) {
    if (!rows.length) return new Map<string, string>();
    const files = db
      .select({ mediaId: mediaFile.mediaId, variant: mediaFile.variant })
      .from(mediaFile)
      .where(
        and(
          inArray(
            mediaFile.mediaId,
            rows.map((m) => m.id),
          ),
          inArray(mediaFile.variant, [...PREVIEW]),
        ),
      )
      .all();
    const out = new Map<string, string>();
    for (const m of rows) {
      const have = files.filter((f) => f.mediaId === m.id).map((f) => f.variant);
      const v = PREVIEW.find((p) => have.includes(p));
      if (v) out.set(m.id, fileUrl(m.publicId, v, false));
    }
    return out;
  }

  const publicView = (m: Media, previewUrl: string | null = null) => ({
    publicId: m.publicId,
    type: m.type,
    title: m.title,
    description: m.description,
    width: m.width,
    height: m.height,
    durationMs: m.durationMs,
    createdAt: m.createdAt,
    publishedAt: m.publishedAt,
    previewUrl,
  });
  // passwordHash bleibt draußen; hasPassword reicht der Oberfläche.
  const adminView = (m: Media, previewUrl: string | null = null) => ({
    ...publicView(m, previewUrl),
    id: m.id,
    visibility: m.visibility,
    hasPassword: m.passwordHash !== null,
    status: m.status,
    error: m.error,
    sizeBytes: m.sizeBytes,
    updatedAt: m.updatedAt,
  });

  /** Seite nach (created_at, id) absteigend; id als Tiebreaker hält die Reihenfolge bei gleichen Zeitstempeln stabil. */
  function page<T>(
    cursor: string | undefined,
    where: SQL[],
    view: (m: Media, previewUrl: string | null) => T,
  ) {
    const cur = cursor === undefined ? undefined : decodeCursor(cursor);
    if (cur === null) return null;
    const rows = db
      .select()
      .from(media)
      .where(
        and(
          ...where,
          cur
            ? or(
                lt(media.createdAt, cur.at),
                and(eq(media.createdAt, cur.at), lt(media.id, cur.id)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(media.createdAt), desc(media.id))
      .limit(PAGE + 1)
      .all();
    const items = rows.slice(0, PAGE);
    const prev = previews(items);
    return {
      items: items.map((m) => view(m, prev.get(m.id) ?? null)),
      nextCursor: rows.length > PAGE ? encodeCursor(items[PAGE - 1]!) : null,
    };
  }

  const ownMedia = (c: Context<Vars>) => {
    const id = c.req.param("id") ?? "";
    return UUID.test(id) ? db.select().from(media).where(eq(media.id, id)).get() : undefined;
  };

  // ---------- Verwaltung (Session + CSRF) ----------

  const adminQuery = z.object({
    type: z.enum(mediaTypes).optional(),
    status: z.enum(mediaStatuses).optional(),
    cursor: z.string().max(100).optional(),
  });
  r.get("/media", authed, (c) => {
    const q = adminQuery.safeParse(c.req.query());
    if (!q.success) return bad(c);
    const res = page(
      q.data.cursor,
      [
        q.data.type ? eq(media.type, q.data.type) : undefined,
        q.data.status ? eq(media.status, q.data.status) : undefined,
      ].filter((w): w is SQL => w !== undefined),
      adminView,
    );
    return res ? c.json(res) : bad(c);
  });

  r.get("/media/:id", authed, (c) => {
    const m = ownMedia(c);
    return m ? c.json({ ...adminView(m), files: filesOf(m, true) }) : notFound(c);
  });

  r.patch("/media/:id", authed, async (c) => {
    const m = ownMedia(c);
    if (!m) return notFound(c);
    const body = await parse(c, patchBody);
    if (!body) return bad(c);
    const visibility = body.visibility ?? m.visibility;
    // Wechsel auf "password" braucht ein Passwort; ein Passwort ohne Stufe "password" wäre ein Fehler im Aufruf.
    if (visibility === "password" ? m.visibility !== "password" && !body.password : body.password)
      return bad(c);
    const passwordHash =
      visibility !== "password"
        ? null
        : body.password
          ? await hashSecret(body.password)
          : m.passwordHash;
    db.update(media)
      .set({
        title: body.title ?? m.title,
        description: body.description ?? m.description,
        visibility,
        passwordHash,
        updatedAt: new Date(),
      })
      .where(eq(media.id, m.id))
      .run();
    return c.json(adminView(db.select().from(media).where(eq(media.id, m.id)).get()!));
  });

  r.delete("/media/:id", authed, async (c) => {
    const m = ownMedia(c);
    if (!m) return notFound(c);
    // Erst Dateien, dann Zeilen: schlägt das Löschen fehl, bleiben die Zeilen und der Aufruf lässt sich wiederholen.
    for (const f of db.select().from(mediaFile).where(eq(mediaFile.mediaId, m.id)).all())
      await storage.delete(f.storageKey);
    const tmp = join(uploadDir(env), m.id); // m.id ist eine geprüfte UUID, kein Nutzerpfad
    await rm(tmp, { force: true });
    await rm(`${tmp}.json`, { force: true });
    db.delete(media).where(eq(media.id, m.id)).run(); // media_file und job per Cascade
    return c.body(null, 204);
  });

  r.post("/media/:id/retry", authed, (c) => {
    const m = ownMedia(c);
    if (!m) return notFound(c);
    const hasSource =
      existsSync(join(uploadDir(env), m.id)) ||
      db
        .select({ id: mediaFile.id })
        .from(mediaFile)
        .where(and(eq(mediaFile.mediaId, m.id), eq(mediaFile.variant, "original")))
        .get() !== undefined;
    if (m.status !== "failed" || !hasSource) return c.json({ error: "invalid_state" }, 409);
    assertTransition(m.status, "processing");
    const now = new Date();
    db.transaction((tx) => {
      tx.update(media)
        .set({ status: "processing", error: null, updatedAt: now })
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
    return c.json(adminView(db.select().from(media).where(eq(media.id, m.id)).get()!));
  });

  // ---------- Öffentlich ----------

  const publicMedia = (pid: string) =>
    PUBLIC_ID.test(pid) ? db.select().from(media).where(eq(media.publicId, pid)).get() : undefined;

  r.post("/media/:publicId/unlock", async (c) => {
    const pid = c.req.param("publicId");
    const m = publicMedia(pid);
    // Unbekannt, nicht fertig und "kein Passwort-Medium" sehen von außen gleich aus.
    if (!m || m.status !== "ready" || m.visibility !== "password" || !m.passwordHash)
      return notFound(c);
    const body = await parse(c, z.object({ password: z.string().min(1).max(256) }));
    if (!body) return bad(c);
    const ipKey = `unlock:ip:${clientIp(c)}:${pid}`;
    const mediaKey = `unlock:media:${pid}`;
    // claim zählt vor dem await (parallele Versuche überrennen die Grenze nicht); Erfolg setzt den IP-Zähler zurück.
    const blocked =
      guard(c, db, [[mediaKey, UNLOCK_MEDIA_MAX]]) ?? claim(c, db, [[ipKey, UNLOCK_IP_MAX]]);
    if (blocked) return blocked;
    if (!(await verifySecret(m.passwordHash, body.password))) {
      recordFailure(db, [mediaKey]);
      return c.json({ error: "credentials" }, 401);
    }
    clearFailures(db, ipKey);
    setCookie(c, unlockCookie(pid), signUnlock(env, pid, m.passwordHash, Date.now()), {
      httpOnly: true,
      sameSite: "Lax",
      secure: env.COOKIE_SECURE,
      path: "/",
      maxAge: UNLOCK_TTL_SEC,
    });
    return c.body(null, 204);
  });

  const publicQuery = adminQuery.pick({ type: true, cursor: true });
  r.get("/public/media", (c) => {
    const q = publicQuery.safeParse(c.req.query());
    if (!q.success) return bad(c);
    const res = page(
      q.data.cursor,
      [
        eq(media.visibility, "public"),
        eq(media.status, "ready"),
        q.data.type ? eq(media.type, q.data.type) : undefined,
      ].filter((w): w is SQL => w !== undefined),
      publicView,
    );
    return res ? c.json(res) : bad(c);
  });

  r.get("/public/media/:publicId", (c) => {
    const m = publicMedia(c.req.param("publicId"));
    const unlocked =
      m !== undefined &&
      verifyUnlock(
        env,
        m.publicId,
        m.passwordHash,
        getCookie(c, unlockCookie(m.publicId)),
        Date.now(),
      );
    if (!m || !canView(m, null, unlocked)) return notFound(c);
    c.header("cache-control", "private, no-store");
    if (m.visibility !== "public") c.header("x-robots-tag", "noindex");
    return c.json({ ...publicView(m), visibility: m.visibility, files: filesOf(m, false) });
  });

  return r;
}
