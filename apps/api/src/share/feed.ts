import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { collection, collectionItem, media, mediaFile, mediaTypes, type Db } from "@hysocial/db";
import { bad } from "../http.ts";
import { PUBLIC_ID } from "../media/domain.ts";
import { enabledTypes } from "./profile.ts";

export const FEED_MAX = 50;

const query = z.object({
  type: z.enum(mediaTypes).optional(),
  collection: z.string().regex(PUBLIC_ID).optional(),
  limit: z
    .string()
    .regex(/^\d{1,3}$/)
    .optional(),
});

/** Feed-Einträge: nur public + ready, nur die Varianten web/display (und feed als Bild), nie original. */
export function feedRoutes(db: Db) {
  const r = new Hono();

  r.get("/public/feed-items", (c) => {
    const q = query.safeParse(c.req.query());
    if (!q.success) return bad(c);
    const limit = Math.min(Math.max(Number(q.data.limit ?? FEED_MAX), 1), FEED_MAX);

    // Abgeschaltete Medienart: wie unbekannt (Typ-Feeds, auch der Podcast-Feed, antworten 404).
    const on = enabledTypes(db);
    if (q.data.type && !on.includes(q.data.type))
      return c.json({ error: "not_found" }, 404, { "cache-control": "no-store" });

    // unlisted/private-Sammlungen haben keinen Feed: 404 wie bei unbekannter ID.
    const col = q.data.collection
      ? db
          .select()
          .from(collection)
          .where(
            and(eq(collection.publicId, q.data.collection), eq(collection.visibility, "public")),
          )
          .get()
      : undefined;
    if (q.data.collection && !col)
      return c.json({ error: "not_found" }, 404, { "cache-control": "no-store" });

    const where: SQL[] = [
      eq(media.visibility, "public"),
      eq(media.status, "ready"),
      inArray(media.type, on),
      // Bild: display, alles andere: web. Fehlt die Datei, fällt der Eintrag aus dem Join.
      sql`${mediaFile.variant} = case when ${media.type} = 'image' then 'display' else 'web' end`,
    ];
    if (q.data.type) where.push(eq(media.type, q.data.type));
    const cols = { m: media, f: mediaFile };
    const rows = col
      ? db
          .select(cols)
          .from(collectionItem)
          .innerJoin(media, eq(media.id, collectionItem.mediaId))
          .innerJoin(mediaFile, eq(mediaFile.mediaId, media.id))
          .where(and(eq(collectionItem.collectionId, col.id), ...where))
          .orderBy(asc(collectionItem.position))
          .limit(limit)
          .all()
      : db
          .select(cols)
          .from(media)
          .innerJoin(mediaFile, eq(mediaFile.mediaId, media.id))
          .where(and(...where))
          .orderBy(desc(sql`coalesce(${media.publishedAt}, ${media.createdAt})`), desc(media.id))
          .limit(limit)
          .all();

    const withFeed = new Set(
      rows.length
        ? db
            .select({ id: mediaFile.mediaId })
            .from(mediaFile)
            .where(
              and(
                eq(mediaFile.variant, "feed"),
                inArray(
                  mediaFile.mediaId,
                  rows.map((x) => x.m.id),
                ),
              ),
            )
            .all()
            .map((x) => x.id)
        : [],
    );
    return c.json({
      collection: col ? { title: col.title, description: col.description } : null,
      items: rows.map(({ m, f }) => ({
        publicId: m.publicId,
        title: m.title,
        description: m.description,
        publishedAt: m.publishedAt,
        createdAt: m.createdAt,
        durationMs: m.durationMs,
        season: m.season,
        episode: m.episode,
        explicit: m.explicit,
        enclosure: { variant: f.variant, mime: f.mime, sizeBytes: f.sizeBytes },
        hasFeedImage: withFeed.has(m.id),
      })),
    });
  });

  return r;
}
