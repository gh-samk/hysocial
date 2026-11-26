import { createHmac } from "node:crypto";
import { and, desc, eq, gte, sql, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { getCookie } from "hono/cookie";
import type { SQLiteColumn, SelectedFields } from "drizzle-orm/sqlite-core";
import { z } from "zod";
import type { Env } from "@hysocial/config";
import {
  dayKey,
  instanceProfile,
  media,
  mediaTypes,
  note,
  noteStatDaily,
  statDaily,
  type Db,
} from "@hysocial/db";
import { clientIp } from "./client-ip.ts";
import { bad } from "./http.ts";
import { PUBLIC_ID } from "./media/domain.ts";
import { mediaViews, UUID, type Vars } from "./media/shared.ts";
import { unlockCookieName, verifyUnlock } from "./media/signing.ts";
import { isBot, shouldCount, type CountInput } from "./ops/domain.ts";
import { safeEqual } from "./safe-equal.ts";
import { loadSite } from "./share/profile.ts";
import { createVisitorDedup } from "./visitors.ts";
import { currentSession, type SessionEnv } from "./session.ts";

export type StatsEnv = SessionEnv & Pick<Env, "APP_URL">;

// Höchstens so viele Zähler-Schreibvorgänge je Medium und Minute: ein Skript kann die Zahlen nicht beliebig aufblähen.
const CAP_PER_MINUTE = 60;

/** Geheimnis zwischen Web und API für den internen Zählaufruf (beide haben SESSION_SECRET); eigener Zweck "stats". */
export const internalToken = (env: Pick<Env, "SESSION_SECRET">) =>
  createHmac("sha256", env.SESSION_SECRET).update("stats").digest("hex");

/** Wer zählt: IP und User-Agent dienen nur dem flüchtigen Besucherschlüssel (siehe visitors.ts), nie der Speicherung. */
export type Visitor = { ip: string; ua: string };

/** Zähler schreiben. Gespeichert wird nur (Beitrag, Tag, Anzahl); IP und User-Agent kommen hier nie an. */
export function createStats(db: Db) {
  const minutes = new Map<string, { minute: number; n: number }>(); // shortcut: Prozessspeicher, je Beitrag ein Eintrag
  const repeat = createVisitorDedup();
  const enabled = () =>
    db.select({ on: instanceProfile.statsEnabled }).from(instanceProfile).get()?.on ?? true;

  /** Wiederholung desselben Besuchers und Obergrenze je Beitrag und Minute; true = darf gezählt werden. */
  const admit = (kind: string, id: string, now: Date, visitor?: Visitor) => {
    if (visitor && repeat(kind, id, visitor, now)) return false;
    const minute = Math.floor(now.getTime() / 60_000);
    const slot = minutes.get(id);
    if (!slot || slot.minute !== minute) minutes.set(id, { minute, n: 1 });
    else if (slot.n >= CAP_PER_MINUTE) return false;
    else slot.n++;
    return true;
  };

  /**
   * Prüft die Zählregeln und schreibt dann einen Zähler hoch; liefert, ob gezählt wurde. Mit `visitor` zählt derselbe
   * Besucher je Beitrag und Art (views/plays) innerhalb von 30 Minuten nur einmal.
   */
  const count = (
    kind: "views" | "plays",
    input: Omit<CountInput, "statsEnabled">,
    now = new Date(),
    visitor?: Visitor,
  ) => {
    if (!shouldCount({ ...input, statsEnabled: enabled() })) return false;
    const id = input.media.id;
    if (!admit(kind, id, now, visitor)) return false;
    db.insert(statDaily)
      .values({ mediaId: id, day: dayKey(now), [kind]: 1 })
      .onConflictDoUpdate({
        target: [statDaily.mediaId, statDaily.day],
        set: { [kind]: sql`${statDaily[kind]} + 1` },
      })
      .run();
    return true;
  };

  /** Aufruf eines Tweets: public/unlisted, Bereich an, Statistik an, nie der Besitzer. */
  const countNote = (
    n: Pick<typeof note.$inferSelect, "id" | "ownerId" | "visibility">,
    viewer: { ownerId: string } | null,
    now = new Date(),
    visitor?: Visitor,
  ) => {
    if (
      !enabled() ||
      !loadSite(db).notesEnabled ||
      n.visibility === "private" ||
      viewer?.ownerId === n.ownerId ||
      !admit("views", n.id, now, visitor)
    )
      return false;
    db.insert(noteStatDaily)
      .values({ noteId: n.id, day: dayKey(now), views: 1 })
      .onConflictDoUpdate({
        target: [noteStatDaily.noteId, noteStatDaily.day],
        set: { views: sql`${noteStatDaily.views} + 1` },
      })
      .run();
    return true;
  };
  return { enabled, count, countNote };
}

export type Stats = ReturnType<typeof createStats>;

const TYPES = [...mediaTypes, "note"] as const;
const query = z.object({
  mediaId: z.string().regex(UUID).optional(),
  type: z.enum(TYPES).optional(),
  days: z.coerce.number().int().min(1).max(365).default(30),
});

const sumOf = (col: SQLiteColumn) => sql`coalesce(sum(${col}), 0)`.mapWith(Number);

/** Visitor für den Besucherschlüssel; nur auswerten, nie speichern oder loggen. */
export const visitorOf = (c: Context): Visitor => ({
  ip: clientIp(c),
  ua: c.req.header("user-agent") ?? "",
});

export function statsRoutes(env: StatsEnv & Pick<Env, "SESSION_SECRET">, db: Db, stats: Stats) {
  const r = new Hono<Vars>();
  const { authed } = mediaViews(env, db);
  const internal = (c: Context) => safeEqual(internalToken(env), c.req.header("x-internal") ?? "");

  // Interner Aufruf der Web-Seite beim Seitenaufruf. Antwortet nie, ob gezählt wurde (kein Existenzorakel).
  // IP (x-forwarded-for der Web-Seite) und User-Agent bilden nur den flüchtigen Besucherschlüssel im Arbeitsspeicher.
  // Caddy sperrt /api/internal/* zusätzlich.
  r.post("/internal/hit/:publicId", (c) => {
    if (!internal(c)) return c.json({ error: "not_found" }, 404);
    const pid = c.req.param("publicId");
    const m = PUBLIC_ID.test(pid)
      ? db.select().from(media).where(eq(media.publicId, pid)).get()
      : undefined;
    if (m && !isBot(c.req.header("user-agent"))) {
      const s = currentSession(c, db, env);
      stats.count(
        "views",
        {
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
        },
        new Date(),
        visitorOf(c),
      );
    }
    return c.body(null, 204);
  });

  // Aufruf eines Tweets (/n/<id>), gleiche Regeln wie bei Medien.
  r.post("/internal/hit-note/:publicId", (c) => {
    if (!internal(c)) return c.json({ error: "not_found" }, 404);
    const pid = c.req.param("publicId");
    const n = PUBLIC_ID.test(pid)
      ? db.select().from(note).where(eq(note.publicId, pid)).get()
      : undefined;
    if (n && !isBot(c.req.header("user-agent"))) {
      const s = currentSession(c, db, env);
      stats.countNote(n, s ? { ownerId: s.ownerId } : null, new Date(), visitorOf(c));
    }
    return c.body(null, 204);
  });

  r.get("/stats", authed, (c) => {
    const q = query.safeParse(c.req.query());
    if (!q.success) return bad(c);
    const ownerId = c.get("ownerId");
    const from = dayKey(new Date(Date.now() - (q.data.days - 1) * 86_400_000));
    const { type } = q.data;
    let mediaScope: SQL | undefined = eq(media.ownerId, ownerId);
    if (q.data.mediaId) {
      if (type === "note") return bad(c);
      const own = db
        .select({ id: media.id })
        .from(media)
        .where(and(eq(media.id, q.data.mediaId), eq(media.ownerId, ownerId)))
        .get();
      if (!own) return c.json({ error: "not_found" }, 404);
      mediaScope = eq(statDaily.mediaId, own.id);
    }
    // Tweets gehören nur zur Instanz-Sicht (nicht zu einem einzelnen Medium) und zu "Alle" oder "note".
    const withNotes = !q.data.mediaId && (type === undefined || type === "note");
    const withMedia = type !== "note";
    const mediaWhere = (range: boolean, typed: boolean) =>
      and(
        mediaScope,
        typed && type && type !== "note" ? eq(media.type, type) : undefined,
        range ? gte(statDaily.day, from) : undefined,
      );
    const noteWhere = (range: boolean) =>
      and(eq(note.ownerId, ownerId), range ? gte(noteStatDaily.day, from) : undefined);
    const mediaJoined = (sel: SelectedFields) =>
      db.select(sel).from(statDaily).innerJoin(media, eq(media.id, statDaily.mediaId));
    const noteJoined = (sel: SelectedFields) =>
      db.select(sel).from(noteStatDaily).innerJoin(note, eq(note.id, noteStatDaily.noteId));
    const views = sumOf(statDaily.views);
    const plays = sumOf(statDaily.plays);
    const noteViews = sumOf(noteStatDaily.views);

    const total = { views: 0, plays: 0 };
    const days = new Map<string, { day: string; views: number; plays: number }>();
    const bump = (day: string, v: number, p: number) => {
      const d = days.get(day) ?? { day, views: 0, plays: 0 };
      d.views += v;
      d.plays += p;
      days.set(day, d);
    };
    type TopRow = {
      mediaId: string;
      publicId: string;
      type: string;
      title: string;
      views: number;
      plays: number;
    };
    let top: TopRow[] = [];
    if (withMedia) {
      const t = mediaJoined({ views, plays }).where(mediaWhere(false, true)).get() as {
        views: number;
        plays: number;
      };
      total.views += t.views;
      total.plays += t.plays;
      for (const row of mediaJoined({ day: statDaily.day, views, plays })
        .where(mediaWhere(true, true))
        .groupBy(statDaily.day)
        .all() as { day: string; views: number; plays: number }[])
        bump(row.day, row.views, row.plays);
      // Die Rangliste gibt es nur für die ganze Instanz.
      if (!q.data.mediaId)
        top = mediaJoined({
          mediaId: media.id,
          publicId: media.publicId,
          type: media.type,
          title: media.title,
          views,
          plays,
        })
          .where(mediaWhere(true, true))
          .groupBy(media.id)
          .orderBy(desc(views), desc(plays))
          .limit(5)
          .all() as TopRow[];
    }
    if (withNotes) {
      total.views += noteJoined({ v: noteViews }).where(noteWhere(false)).get()!.v as number;
      for (const row of noteJoined({ day: noteStatDaily.day, views: noteViews })
        .where(noteWhere(true))
        .groupBy(noteStatDaily.day)
        .all() as { day: string; views: number }[])
        bump(row.day, row.views, 0);
      top = [
        ...top,
        ...(
          noteJoined({
            mediaId: note.id,
            publicId: note.publicId,
            title: sql<string>`substr(${note.body}, 1, 80)`,
            views: noteViews,
          })
            .where(noteWhere(true))
            .groupBy(note.id)
            .orderBy(desc(noteViews))
            .limit(5)
            .all() as Omit<TopRow, "type" | "plays">[]
        ).map((n) => ({ ...n, type: "note", plays: 0 })),
      ]
        .sort((x, y) => y.views - x.views || y.plays - x.plays)
        .slice(0, 5);
    }

    // Je Art für den Zeitraum, unabhängig vom Filter (die Oberfläche zeigt damit alle Arten und den Filter).
    const byType = new Map<string, { type: string; views: number; plays: number }>(
      TYPES.map((t) => [t, { type: t, views: 0, plays: 0 }]),
    );
    for (const row of mediaJoined({ type: media.type, views, plays })
      .where(mediaWhere(true, false))
      .groupBy(media.type)
      .all() as { type: string; views: number; plays: number }[])
      Object.assign(byType.get(row.type)!, { views: row.views, plays: row.plays });
    if (!q.data.mediaId)
      byType.get("note")!.views = noteJoined({ v: noteViews }).where(noteWhere(true)).get()!
        .v as number;

    return c.json({
      enabled: stats.enabled(),
      total,
      series: [...days.values()].sort((x, y) => x.day.localeCompare(y.day)),
      top,
      byType: [...byType.values()].map((t) =>
        t.type === "image" || t.type === "note" ? { ...t, plays: 0 } : t,
      ),
    });
  });

  return r;
}
