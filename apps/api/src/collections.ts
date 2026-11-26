import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import {
  collection,
  collectionItem,
  collectionVisibilities,
  media,
  mediaVisibilities,
  type Db,
} from "@hysocial/db";
import { bad, parse } from "./http.ts";
import { PUBLIC_ID, publicId } from "./media/domain.ts";
import { mediaViews, UUID, type Vars } from "./media/shared.ts";
import type { MediaRoutesEnv } from "./media/routes.ts";
import { collectionShows } from "./share/domain.ts";
import { enabledTypes } from "./share/profile.ts";

const PAGE = 24;
const MAX_ITEMS = 500;

/** Positionen einer Sammlung wieder lückenlos 0..n-1 (nach dem Löschen eines Mediums). */
export function compactPositions(db: Pick<Db, "select" | "update">, collectionId: string) {
  const rows = db
    .select({ mediaId: collectionItem.mediaId })
    .from(collectionItem)
    .where(eq(collectionItem.collectionId, collectionId))
    .orderBy(asc(collectionItem.position))
    .all();
  rows.forEach((r, position) =>
    db
      .update(collectionItem)
      .set({ position })
      .where(
        and(eq(collectionItem.collectionId, collectionId), eq(collectionItem.mediaId, r.mediaId)),
      )
      .run(),
  );
}

const createBody = z.strictObject({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).optional(),
  visibility: z.enum(collectionVisibilities).optional(),
});
const patchBody = createBody.partial();
const itemsBody = z.strictObject({ mediaIds: z.array(z.string().regex(UUID)).max(MAX_ITEMS) });

export function collectionRoutes(env: MediaRoutesEnv, db: Db) {
  const r = new Hono<Vars>();
  const { authed, previews, publicView } = mediaViews(env, db);
  const notFound = (c: Context) =>
    c.json({ error: "not_found" }, 404, { "cache-control": "no-store" });

  const count = (id: string) =>
    db
      .select({ n: sql<number>`count(*)` })
      .from(collectionItem)
      .where(eq(collectionItem.collectionId, id))
      .get()!.n;
  const adminView = (c: typeof collection.$inferSelect) => ({
    id: c.id,
    publicId: c.publicId,
    title: c.title,
    description: c.description,
    visibility: c.visibility,
    itemCount: count(c.id),
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  });
  /** Bis zu vier Vorschau-URLs der ersten Beiträge für die Karten der Verwaltung. */
  const covers = (id: string) => {
    const rows = db
      .select({ m: media })
      .from(collectionItem)
      .innerJoin(media, eq(media.id, collectionItem.mediaId))
      .where(eq(collectionItem.collectionId, id))
      .orderBy(asc(collectionItem.position))
      .limit(4)
      .all()
      .map((x) => x.m);
    const prev = previews(rows);
    return rows.flatMap((m) => prev.get(m.id) ?? []);
  };
  const own = (c: Context) => {
    const id = c.req.param("id") ?? "";
    return UUID.test(id)
      ? db.select().from(collection).where(eq(collection.id, id)).get()
      : undefined;
  };

  // ---------- Verwaltung (Session + CSRF) ----------

  r.get("/collections", authed, (c) =>
    c.json({
      items: db
        .select()
        .from(collection)
        .orderBy(asc(collection.createdAt), asc(collection.id))
        .all()
        .map((col) => ({ ...adminView(col), covers: covers(col.id) })),
    }),
  );

  r.post("/collections", authed, async (c) => {
    const body = await parse(c, createBody);
    if (!body) return bad(c);
    const now = new Date();
    const row = db
      .insert(collection)
      .values({
        id: crypto.randomUUID(),
        ownerId: c.get("ownerId"),
        publicId: publicId(),
        title: body.title,
        description: body.description ?? "",
        visibility: body.visibility ?? "private",
        createdAt: now,
        updatedAt: now,
      })
      .returning()
      .get();
    return c.json(adminView(row), 201);
  });

  r.get("/collections/:id", authed, (c) => {
    const col = own(c);
    if (!col) return notFound(c);
    const rows = db
      .select({ m: media, position: collectionItem.position })
      .from(collectionItem)
      .innerJoin(media, eq(media.id, collectionItem.mediaId))
      .where(eq(collectionItem.collectionId, col.id))
      .orderBy(asc(collectionItem.position))
      .all();
    const prev = previews(rows.map((x) => x.m));
    return c.json({
      ...adminView(col),
      items: rows.map(({ m, position }) => ({
        ...publicView(m, prev.get(m.id) ?? null),
        id: m.id,
        visibility: m.visibility,
        status: m.status,
        position,
      })),
    });
  });

  r.patch("/collections/:id", authed, async (c) => {
    const col = own(c);
    if (!col) return notFound(c);
    const body = await parse(c, patchBody);
    if (!body) return bad(c);
    const row = db
      .update(collection)
      .set({
        title: body.title ?? col.title,
        description: body.description ?? col.description,
        visibility: body.visibility ?? col.visibility,
        updatedAt: new Date(),
      })
      .where(eq(collection.id, col.id))
      .returning()
      .get();
    return c.json(adminView(row));
  });

  r.delete("/collections/:id", authed, (c) => {
    const col = own(c);
    if (!col) return notFound(c);
    db.delete(collection).where(eq(collection.id, col.id)).run(); // collection_item per Cascade
    return c.body(null, 204);
  });

  // Ersetzt die geordnete Liste atomar; fremde, unbekannte oder doppelte IDs lassen alles unverändert.
  r.put("/collections/:id/items", authed, async (c) => {
    const col = own(c);
    if (!col) return notFound(c);
    const body = await parse(c, itemsBody);
    if (!body || new Set(body.mediaIds).size !== body.mediaIds.length) return bad(c);
    const ids = body.mediaIds;
    const found = ids.length
      ? db
          .select({ id: media.id })
          .from(media)
          .where(and(inArray(media.id, ids), eq(media.ownerId, col.ownerId)))
          .all().length
      : 0;
    if (found !== ids.length) return bad(c);
    db.transaction((tx) => {
      tx.delete(collectionItem).where(eq(collectionItem.collectionId, col.id)).run();
      if (ids.length)
        tx.insert(collectionItem)
          .values(
            ids.map((mediaId, position) => ({
              collectionId: col.id,
              mediaId,
              ownerId: col.ownerId,
              position,
            })),
          )
          .run();
      tx.update(collection).set({ updatedAt: new Date() }).where(eq(collection.id, col.id)).run();
    });
    return c.json(adminView(db.select().from(collection).where(eq(collection.id, col.id)).get()!));
  });

  // ---------- Öffentlich ----------

  /** Sichtbarkeiten, die diese Sammlung zeigt; die einzige Regel steht in collectionShows. */
  const shown = (v: (typeof collection.$inferSelect)["visibility"]) =>
    mediaVisibilities.filter((m) => collectionShows(v, m));
  const visibleItems = (col: typeof collection.$inferSelect) =>
    and(
      eq(collectionItem.collectionId, col.id),
      eq(media.status, "ready"),
      inArray(media.type, enabledTypes(db)),
      inArray(media.visibility, shown(col.visibility)),
    );

  r.get("/public/collections", (c) => {
    const cols = db
      .select()
      .from(collection)
      .where(eq(collection.visibility, "public"))
      .orderBy(asc(collection.createdAt), asc(collection.id))
      .all();
    return c.json({
      items: cols.map((col) => ({
        publicId: col.publicId,
        title: col.title,
        description: col.description,
        itemCount: db
          .select({ n: sql<number>`count(*)` })
          .from(collectionItem)
          .innerJoin(media, eq(media.id, collectionItem.mediaId))
          .where(visibleItems(col))
          .get()!.n,
      })),
    });
  });

  r.get("/public/collections/:publicId", (c) => {
    const pid = c.req.param("publicId");
    const col = PUBLIC_ID.test(pid)
      ? db.select().from(collection).where(eq(collection.publicId, pid)).get()
      : undefined;
    if (!col || col.visibility === "private") return notFound(c);
    const cursor = c.req.query("cursor");
    if (cursor !== undefined && !/^\d{1,6}$/.test(cursor)) return bad(c);
    const rows = db
      .select({ m: media, position: collectionItem.position })
      .from(collectionItem)
      .innerJoin(media, eq(media.id, collectionItem.mediaId))
      .where(
        and(
          visibleItems(col),
          cursor === undefined ? undefined : gt(collectionItem.position, Number(cursor)),
        ),
      )
      .orderBy(asc(collectionItem.position))
      .limit(PAGE + 1)
      .all();
    const items = rows.slice(0, PAGE);
    const prev = previews(items.map((x) => x.m));
    if (col.visibility === "unlisted") c.header("x-robots-tag", "noindex");
    return c.json({
      publicId: col.publicId,
      title: col.title,
      description: col.description,
      visibility: col.visibility,
      items: items.map(({ m }) => publicView(m, prev.get(m.id) ?? null)),
      nextCursor: rows.length > PAGE ? String(items[PAGE - 1]!.position) : null,
    });
  });

  return r;
}
