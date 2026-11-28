import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { and, desc, eq, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { Env } from "@hysocial/config";
import {
  aiToken,
  job,
  media,
  mediaFile,
  mediaCreators,
  mediaStatuses,
  mediaTag,
  mediaTypes,
  mediaVisibilities,
  reindexMedia,
} from "@hysocial/db";
import type { Db } from "@hysocial/db";
import type { Storage } from "@hysocial/storage";
import { clientIp } from "../client-ip.ts";
import { bad, claim, guard, parse } from "../http.ts";
import { enabledTypes } from "../share/profile.ts";
import { buildMatchQuery, normalizeTag, normalizeTags } from "../share/domain.ts";
import { hashSecret, verifySecret } from "../password.ts";
import { clearFailures, recordFailure } from "../rate-limit.ts";
import type { SessionEnv } from "../session.ts";
import { assertTransition, canView, PUBLIC_ID } from "./domain.ts";
import {
  extractFrame,
  POSTER_MAX_BYTES,
  renderPoster,
  resetPoster,
  setCustomPoster,
} from "./poster.ts";
import { removeMedia } from "./remove.ts";
import {
  ADMIN_PAGE,
  decodeCursor,
  encodeCursor,
  mediaViews,
  PAGE,
  UUID,
  type Vars,
} from "./shared.ts";
import { signUnlock, UNLOCK_TTL_SEC, unlockCookieName, verifyUnlock } from "./signing.ts";
import { uploadDir } from "../uploads.ts";

export type MediaRoutesEnv = SessionEnv & Pick<Env, "APP_URL" | "DATA_DIR">;

type Media = typeof media.$inferSelect;

/** Rohes Bild als Body; die globale 64-KB-Grenze (app.ts) gilt hier nicht, die Route setzt ihre eigene. */
export const POSTER_PATH = /^\/api\/media\/[^/]+\/poster$/;
const FRAME_MAX_PER_MINUTE = 30; // ffmpeg-Aufrufe für "Bild aus Video wählen"
const frameBody = z.strictObject({ t: z.number().min(0).max(86_400) });

const UNLOCK_IP_MAX = 5; // Fehlversuche je IP + Medium (Fenster siehe rate-limit.ts)
const UNLOCK_MEDIA_MAX = 50; // Fehlversuche je Medium über alle IPs
const SEARCH_IP_MAX = 30; // Suchanfragen je IP und Minute
const SEARCH_WINDOW_MS = 60_000;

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
    posterSource: m.posterSource,
    createdVia: m.createdVia,
    // Für die Oberfläche eindeutig: Herkunft samt Schlüsselname (auch nach Widerruf) und ob es ein KI-Entwurf ist.
    createdBy: {
      via: m.createdVia,
      ...(m.createdByTokenId && {
        tokenName:
          db
            .select({ n: aiToken.name })
            .from(aiToken)
            .where(eq(aiToken.id, m.createdByTokenId))
            .get()?.n ?? null,
      }),
    },
    draft: m.createdVia === "ai" && m.visibility === "private",
    updatedAt: m.updatedAt,
  });

  /** Seite nach (created_at, id) absteigend; id als Tiebreaker hält die Reihenfolge bei gleichen Zeitstempeln stabil. */
  function page<T>(
    cursor: string | undefined,
    where: SQL[],
    view: (m: Media, previewUrl: string | null) => T,
    size = PAGE,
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
      .limit(size + 1)
      .all();
    const items = rows.slice(0, size);
    const prev = previews(items);
    return {
      items: items.map((m) => view(m, prev.get(m.id) ?? null)),
      nextCursor: rows.length > size ? encodeCursor(items[size - 1]!) : null,
    };
  }

  // Die Verwaltung nimmt die UUID oder die öffentliche Kennung (Bearbeiten-Knopf an Beiträgen im Feed kennt nur diese).
  const ownMedia = (c: Context<Vars>) => {
    const id = c.req.param("id") ?? "";
    if (UUID.test(id)) return db.select().from(media).where(eq(media.id, id)).get();
    return PUBLIC_ID.test(id)
      ? db.select().from(media).where(eq(media.publicId, id)).get()
      : undefined;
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
    visibility: z.enum(mediaVisibilities).optional(),
    created_via: z.enum(mediaCreators).optional(),
    // Titelsuche der Verwaltung: Teilstring ohne Groß-/Kleinschreibung; % und _ gelten wörtlich.
    q: z.string().trim().max(100).optional(),
    cursor: z.string().max(100).optional(),
  });
  r.get("/media", authed, (c) => {
    const q = adminQuery.safeParse(c.req.query());
    if (!q.success) return bad(c);
    const where = [
      q.data.type ? eq(media.type, q.data.type) : undefined,
      q.data.status ? eq(media.status, q.data.status) : undefined,
      q.data.visibility ? eq(media.visibility, q.data.visibility) : undefined,
      q.data.q
        ? sql`${media.title} like ${`%${q.data.q.replace(/[\\%_]/g, "\\$&")}%`} escape '\\'`
        : undefined,
      q.data.created_via ? eq(media.createdVia, q.data.created_via) : undefined,
    ].filter((w): w is SQL => w !== undefined);
    const res = page(q.data.cursor, where, adminView, ADMIN_PAGE);
    return res
      ? c.json({
          ...res,
          // Treffer insgesamt (alle Seiten) für "Seite x von y".
          total: db
            .select({ n: sql<number>`count(*)` })
            .from(media)
            .where(and(...where))
            .get()!.n,
          // Zähler "Entwürfe von KI" für Filter und Dashboard.
          draftCount: db
            .select({ n: sql<number>`count(*)` })
            .from(media)
            .where(and(eq(media.createdVia, "ai"), eq(media.visibility, "private")))
            .get()!.n,
        })
      : bad(c);
  });

  // Sammelaktionen der KI-Entwürfe: nur created_via "ai" und privat; alles andere wird übersprungen, nie angefasst.
  const bulkBody = z
    .strictObject({
      action: z.enum(["publish", "discard"]),
      visibility: z.enum(["public", "unlisted"]).default("public"),
      ids: z.array(z.string().regex(UUID)).min(1).max(100).optional(),
      all: z.literal(true).optional(),
    })
    .refine((b) => (b.ids === undefined) !== (b.all === undefined));
  r.post("/media/bulk", authed, async (c) => {
    const body = await parse(c, bulkBody);
    if (!body) return bad(c);
    const drafts = db
      .select()
      .from(media)
      .where(
        and(
          eq(media.ownerId, c.get("ownerId")),
          eq(media.createdVia, "ai"),
          eq(media.visibility, "private"),
          body.ids ? inArray(media.id, body.ids) : undefined,
        ),
      )
      .limit(500)
      .all();
    for (const m of drafts) {
      if (body.action === "discard") await removeMedia(env, db, storage, m);
      else
        db.transaction((tx) => {
          tx.update(media)
            .set({ visibility: body.visibility, createdVia: "user", updatedAt: new Date() })
            .where(eq(media.id, m.id))
            .run();
          reindexMedia(tx, m.id);
        });
    }
    return c.json({
      done: drafts.length,
      skipped: (body.ids?.length ?? drafts.length) - drafts.length,
    });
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
          ...(visibility !== "private" && { createdVia: "user" as const }), // Veröffentlichen beendet den KI-Entwurf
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
    await removeMedia(env, db, storage, m);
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

  // ---------- Titelbild (nur Video und Reel) ----------

  /** Eigenes, fertiges Video/Reel oder die passende Fehlerantwort. */
  const posterTarget = (c: Context<Vars>) => {
    const m = ownMedia(c);
    if (!m || m.ownerId !== c.get("ownerId")) return { res: notFound(c) };
    if (m.type !== "video" && m.type !== "reel") return { res: bad(c) };
    if (m.status !== "ready") return { res: c.json({ error: "invalid_state" }, 409) };
    return { m, type: m.type };
  };
  const posterView = (id: string) => {
    const m = db.select().from(media).where(eq(media.id, id)).get()!;
    return { ...adminView(m), tags: tagsOf(m.id), files: filesOf(m, true) };
  };
  const workDir = join(env.DATA_DIR, "tmp", "work");

  r.put(
    "/media/:id/poster",
    authed,
    bodyLimit({ maxSize: POSTER_MAX_BYTES, onError: (c) => c.json({ error: "too_large" }, 413) }),
    async (c) => {
      const t = posterTarget(c);
      if (!t.m) return t.res;
      const rendered = await renderPoster(Buffer.from(await c.req.arrayBuffer()), t.type);
      if (typeof rendered === "string") return c.json({ error: rendered }, 400);
      await setCustomPoster(db, storage, t.m, rendered, t.type);
      return c.json({ ...posterView(t.m.id), ratioMismatch: rendered.ratioMismatch });
    },
  );

  r.post("/media/:id/poster/frame", authed, async (c) => {
    const t = posterTarget(c);
    if (!t.m) return t.res;
    const body = await parse(c, frameBody);
    if (!body || body.t > (t.m.durationMs ?? 0) / 1000) return bad(c);
    const limited = claim(c, db, [["poster:frame", FRAME_MAX_PER_MINUTE]], 60_000);
    if (limited) return limited;
    let frame: Buffer | null;
    try {
      frame = await extractFrame(db, storage, workDir, t.m, body.t);
    } catch {
      return c.json({ error: "frame_failed" }, 422);
    }
    if (!frame) return c.json({ error: "invalid_state" }, 409);
    const rendered = await renderPoster(frame, t.type, false);
    if (typeof rendered === "string") return c.json({ error: "frame_failed" }, 422);
    await setCustomPoster(db, storage, t.m, rendered, t.type);
    return c.json({ ...posterView(t.m.id), ratioMismatch: rendered.ratioMismatch });
  });

  r.delete("/media/:id/poster", authed, async (c) => {
    const t = posterTarget(c);
    if (!t.m) return t.res;
    if (t.m.posterSource === "custom") {
      let done: boolean;
      try {
        done = await resetPoster(db, storage, workDir, t.m);
      } catch {
        return c.json({ error: "frame_failed" }, 422);
      }
      if (!done) return c.json({ error: "invalid_state" }, 409);
    }
    return c.json(posterView(t.m.id));
  });

  // ---------- Öffentlich ----------

  // Abgeschaltete Medienart: öffentlich wie nicht vorhanden (die Daten bleiben).
  const publicMedia = (pid: string) => {
    const m = PUBLIC_ID.test(pid)
      ? db.select().from(media).where(eq(media.publicId, pid)).get()
      : undefined;
    return m && enabledTypes(db).includes(m.type) ? m : undefined;
  };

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
        inArray(media.type, enabledTypes(db)),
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
      [
        eq(media.visibility, "public"),
        eq(media.status, "ready"),
        inArray(media.type, enabledTypes(db)),
        hit,
      ],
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
