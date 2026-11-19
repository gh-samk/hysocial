import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { and, desc, eq, lt, or, sql, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { Env } from "@hysocial/config";
import {
  collectionItem,
  job,
  media,
  mediaFile,
  mediaStatuses,
  mediaTag,
  mediaTypes,
  mediaVisibilities,
  reindexMedia,
} from "@hysocial/db";
import type { Db } from "@hysocial/db";
import type { Storage } from "@hysocial/storage";
import { compactPositions } from "../collections.ts";
import { clientIp } from "../client-ip.ts";
import { bad, claim, guard, parse } from "../http.ts";
import { buildMatchQuery, normalizeTag, normalizeTags } from "../share/domain.ts";
import { hashSecret, verifySecret } from "../password.ts";
import { clearFailures, recordFailure } from "../rate-limit.ts";
import type { SessionEnv } from "../session.ts";
import { assertTransition, canView, PUBLIC_ID } from "./domain.ts";
import { mediaViews, UUID, type Vars } from "./shared.ts";
import { signUnlock, UNLOCK_TTL_SEC, unlockCookieName, verifyUnlock } from "./signing.ts";
import { uploadDir } from "../uploads.ts";

export type MediaRoutesEnv = SessionEnv & Pick<Env, "APP_URL" | "DATA_DIR">;

type Media = typeof media.$inferSelect;

const PAGE = 24;
const UNLOCK_IP_MAX = 5; // Fehlversuche je IP + Medium (Fenster siehe rate-limit.ts)
const UNLOCK_MEDIA_MAX = 50; // Fehlversuche je Medium über alle IPs
const SEARCH_IP_MAX = 30; // Suchanfragen je IP und Minute
const SEARCH_WINDOW_MS = 60_000;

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
  tags: z.array(z.string().max(100)).max(50).optional(),
  // Nur Podcast; null löscht den Wert.
  season: z.int().min(1).max(9999).nullable().optional(),
  episode: z.int().min(1).max(9999).nullable().optional(),
  explicit: z.boolean().optional(),
});

export function mediaRoutes(env: MediaRoutesEnv, db: Db, storage: Storage) {
  const r = new Hono<Vars>();
  const unlockCookie = (pid: string) => unlockCookieName(env, pid);
  const notFound = (c: Context) =>
    c.json({ error: "not_found" }, 404, { "cache-control": "no-store" });

  const { authed, fileUrl, previews, publicView } = mediaViews(env, db);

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
        url: fileUrl(m.publicId, f.variant, true, m.passwordHash),
      }));

  // passwordHash bleibt draußen; hasPassword reicht der Oberfläche.
  const adminView = (m: Media, previewUrl: string | null = null) => ({
    ...publicView(m, previewUrl),
    id: m.id,
    visibility: m.visibility,
    hasPassword: m.passwordHash !== null,
    status: m.status,
    error: m.error,
    sizeBytes: m.sizeBytes,
    season: m.season,
    episode: m.episode,
    explicit: m.explicit,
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

  const tagsOf = (id: string) =>
    db
      .select({ tag: mediaTag.tag })
      .from(mediaTag)
      .where(eq(mediaTag.mediaId, id))
      .orderBy(mediaTag.tag)
      .all()
      .map((t) => t.tag);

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
    return m
      ? c.json({ ...adminView(m), tags: tagsOf(m.id), files: filesOf(m, true) })
      : notFound(c);
  });

  r.patch("/media/:id", authed, async (c) => {
    const m = ownMedia(c);
    if (!m) return notFound(c);
    const body = await parse(c, patchBody);
    if (!body) return bad(c);
    const tags = body.tags === undefined ? undefined : normalizeTags(body.tags);
    if (tags === null) return bad(c);
    if (m.type !== "podcast" && (body.season || body.episode || body.explicit)) return bad(c);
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
    db.transaction((tx) => {
      tx.update(media)
        .set({
          title: body.title ?? m.title,
          description: body.description ?? m.description,
          visibility,
          passwordHash,
          season: body.season === undefined ? m.season : body.season,
          episode: body.episode === undefined ? m.episode : body.episode,
          explicit: body.explicit ?? m.explicit,
          updatedAt: new Date(),
        })
        .where(eq(media.id, m.id))
        .run();
      if (tags) {
        tx.delete(mediaTag).where(eq(mediaTag.mediaId, m.id)).run();
        if (tags.length)
          tx.insert(mediaTag)
            .values(tags.map((tag) => ({ mediaId: m.id, ownerId: m.ownerId, tag })))
            .run();
      }
      reindexMedia(tx, m.id);
    });
    return c.json({
      ...adminView(db.select().from(media).where(eq(media.id, m.id)).get()!),
      tags: tagsOf(m.id),
    });
  });

  r.delete("/media/:id", authed, async (c) => {
    const m = ownMedia(c);
    if (!m) return notFound(c);
    // Erst Dateien, dann Zeilen: schlägt das Löschen fehl, bleiben die Zeilen und der Aufruf lässt sich wiederholen.
    const removed = new Set<string>();
    for (const f of db.select().from(mediaFile).where(eq(mediaFile.mediaId, m.id)).all()) {
      await storage.delete(f.storageKey);
      removed.add(f.storageKey);
    }
    const tmp = join(uploadDir(env), m.id); // m.id ist eine geprüfte UUID, kein Nutzerpfad
    await rm(tmp, { force: true });
    await rm(`${tmp}.json`, { force: true });
    const late = db.transaction((tx) => {
      // Der Worker kann zwischen Lesen und Löschen eine Variante ergänzt haben: nochmals lesen, sonst blieben Waisen im Storage.
      const added = tx
        .select({ key: mediaFile.storageKey })
        .from(mediaFile)
        .where(eq(mediaFile.mediaId, m.id))
        .all()
        .map((f) => f.key)
        .filter((k) => !removed.has(k));
      const cols = tx
        .select({ id: collectionItem.collectionId })
        .from(collectionItem)
        .where(eq(collectionItem.mediaId, m.id))
        .all();
      tx.delete(media).where(eq(media.id, m.id)).run(); // media_file, job, media_tag, collection_item per Cascade
      for (const { id } of cols) compactPositions(tx, id);
      reindexMedia(tx, m.id);
      return added;
    });
    for (const key of late) await storage.delete(key);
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
      reindexMedia(tx, m.id);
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
    return c.json({
      ...publicView(m),
      visibility: m.visibility,
      tags: tagsOf(m.id),
      files: filesOf(m, false),
    });
  });

  // Nur public + ready (wie die Liste). Die Treffer kommen aus dem Index, gefiltert wird trotzdem erneut in media.
  const listPublic = (cursor: string | undefined, hit: SQL) => {
    const res = page(
      cursor,
      [eq(media.visibility, "public"), eq(media.status, "ready"), hit],
      publicView,
    );
    return res;
  };

  r.get("/public/search", (c) => {
    const q = z
      .object({ q: z.string().optional(), cursor: z.string().max(100).optional() })
      .safeParse(c.req.query());
    if (!q.success) return bad(c);
    const blocked = claim(c, db, [[`search:ip:${clientIp(c)}`, SEARCH_IP_MAX]], SEARCH_WINDOW_MS);
    if (blocked) return blocked;
    const match = buildMatchQuery(q.data.q ?? "");
    if (!match) return c.json({ items: [], nextCursor: null });
    const res = listPublic(
      q.data.cursor,
      sql`${media.id} in (select media_id from search_idx where search_idx match ${match})`,
    );
    return res ? c.json(res) : bad(c);
  });

  r.get("/public/tags/:tag", (c) => {
    const tag = c.req.param("tag");
    const cursor = c.req.query("cursor");
    if (normalizeTag(tag) !== tag || (cursor !== undefined && cursor.length > 100)) return bad(c);
    const res = listPublic(
      cursor,
      sql`${media.id} in (select media_id from media_tag where tag = ${tag})`,
    );
    return res ? c.json(res) : bad(c);
  });

  return r;
}
