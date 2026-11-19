import { createHmac } from "node:crypto";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { SQLiteColumn, SelectedFields } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import type { Env } from "@hysocial/config";
import { dayKey, instanceProfile, media, statDaily, type Db } from "@hysocial/db";
import { bad } from "./http.ts";
import { PUBLIC_ID } from "./media/domain.ts";
import { mediaViews, UUID, type Vars } from "./media/shared.ts";
import { unlockCookieName, verifyUnlock } from "./media/signing.ts";
import { isBot, shouldCount, type CountInput } from "./ops/domain.ts";
import { safeEqual } from "./safe-equal.ts";
import { currentSession, type SessionEnv } from "./session.ts";

export type StatsEnv = SessionEnv & Pick<Env, "APP_URL">;

// Höchstens so viele Zähler-Schreibvorgänge je Medium und Minute: ein Skript kann die Zahlen nicht beliebig aufblähen.
const CAP_PER_MINUTE = 600;

/** Geheimnis zwischen Web und API für den internen Zählaufruf (beide haben SESSION_SECRET); eigener Zweck "stats". */
export const internalToken = (env: Pick<Env, "SESSION_SECRET">) =>
  createHmac("sha256", env.SESSION_SECRET).update("stats").digest("hex");

/** Zähler schreiben. Gespeichert wird nur (Medium, Tag, Anzahl); IP und User-Agent kommen hier nie an. */
export function createStats(db: Db) {
  const minutes = new Map<string, { minute: number; n: number }>(); // shortcut: Prozessspeicher, je Medium ein Eintrag
  const enabled = () =>
    db.select({ on: instanceProfile.statsEnabled }).from(instanceProfile).get()?.on ?? true;

  /** Prüft die Zählregeln und schreibt dann einen Zähler hoch; liefert, ob gezählt wurde. */
  const count = (
    kind: "views" | "plays",
    input: Omit<CountInput, "statsEnabled">,
    now = new Date(),
  ) => {
    if (!shouldCount({ ...input, statsEnabled: enabled() })) return false;
    const id = input.media.id;
    const minute = Math.floor(now.getTime() / 60_000);
    const slot = minutes.get(id);
    if (!slot || slot.minute !== minute) minutes.set(id, { minute, n: 1 });
    else if (slot.n >= CAP_PER_MINUTE) return false;
    else slot.n++;
    db.insert(statDaily)
      .values({ mediaId: id, day: dayKey(now), [kind]: 1 })
      .onConflictDoUpdate({
        target: [statDaily.mediaId, statDaily.day],
        set: { [kind]: sql`${statDaily[kind]} + 1` },
      })
      .run();
    return true;
  };
  return { enabled, count };
}

export type Stats = ReturnType<typeof createStats>;

const query = z.object({
  mediaId: z.string().regex(UUID).optional(),
  days: z.coerce.number().int().min(1).max(365).default(30),
});

const sumOf = (col: SQLiteColumn) => sql`coalesce(sum(${col}), 0)`.mapWith(Number);

export function statsRoutes(env: StatsEnv & Pick<Env, "SESSION_SECRET">, db: Db, stats: Stats) {
  const r = new Hono<Vars>();
  const { authed } = mediaViews(env, db);

  // Interner Aufruf der Web-Seite beim Seitenaufruf. Antwortet nie, ob gezählt wurde (kein Existenzorakel).
  // Der User-Agent wird nur ausgewertet, nicht gespeichert oder geloggt. Caddy sperrt /api/internal/* zusätzlich.
  r.post("/internal/hit/:publicId", (c) => {
    if (!safeEqual(internalToken(env), c.req.header("x-internal") ?? ""))
      return c.json({ error: "not_found" }, 404);
    const pid = c.req.param("publicId");
    const m = PUBLIC_ID.test(pid)
      ? db.select().from(media).where(eq(media.publicId, pid)).get()
      : undefined;
    if (m && !isBot(c.req.header("user-agent"))) {
      const s = currentSession(c, db, env);
      stats.count("views", {
        media: m,
        viewer: s ? { ownerId: s.ownerId } : null,
        unlocked: verifyUnlock(
          env,
          m.publicId,
          m.passwordHash,
          getCookie(c, unlockCookieName(env, m.publicId)),
          Date.now(),
        ),
        embed: false,
      });
    }
    return c.body(null, 204);
  });

  r.get("/stats", authed, (c) => {
    const q = query.safeParse(c.req.query());
    if (!q.success) return bad(c);
    const ownerId = c.get("ownerId");
    const from = dayKey(new Date(Date.now() - (q.data.days - 1) * 86_400_000));
    let scope;
    if (q.data.mediaId) {
      const own = db
        .select({ id: media.id })
        .from(media)
        .where(and(eq(media.id, q.data.mediaId), eq(media.ownerId, ownerId)))
        .get();
      if (!own) return c.json({ error: "not_found" }, 404);
      scope = eq(statDaily.mediaId, own.id);
    } else scope = eq(media.ownerId, ownerId);
    const joined = (sel: SelectedFields) =>
      db.select(sel).from(statDaily).innerJoin(media, eq(media.id, statDaily.mediaId));
    const views = sumOf(statDaily.views);
    const plays = sumOf(statDaily.plays);
    const inRange = and(scope, gte(statDaily.day, from));
    return c.json({
      enabled: stats.enabled(),
      total: joined({ views, plays }).where(scope).get(),
      series: joined({ day: statDaily.day, views, plays })
        .where(inRange)
        .groupBy(statDaily.day)
        .orderBy(statDaily.day)
        .all(),
      // Die Rangliste gibt es nur für die ganze Instanz.
      top: q.data.mediaId
        ? []
        : joined({ mediaId: media.id, publicId: media.publicId, title: media.title, views, plays })
            .where(inRange)
            .groupBy(media.id)
            .orderBy(desc(views), desc(plays))
            .limit(5)
            .all(),
    });
  });

  return r;
}
