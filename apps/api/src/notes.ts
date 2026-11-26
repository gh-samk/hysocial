import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { aiToken, mediaCreators, note, noteVisibilities, type Db } from "@hysocial/db";
import { bad, parse } from "./http.ts";
import { PUBLIC_ID, publicId } from "./media/domain.ts";
import type { MediaRoutesEnv } from "./media/routes.ts";
import { decodeCursor, encodeCursor, mediaViews, PAGE, UUID, type Vars } from "./media/shared.ts";
import { normalizeNote } from "./notes-domain.ts";
import { loadSite } from "./share/profile.ts";

type Note = typeof note.$inferSelect;

export const NOTE_ITEMS_MAX = 50;

const bodyField = z
  .string()
  .max(2000) // grobe Obergrenze vor der Zeichenzählung
  .refine((s) => normalizeNote(s) !== null)
  .transform((s) => normalizeNote(s)!);
const createBody = z.strictObject({
  body: bodyField,
  visibility: z.enum(noteVisibilities).default("public"),
});
const patchBody = z
  .strictObject({ body: bodyField, visibility: z.enum(noteVisibilities) })
  .partial()
  .refine((b) => Object.keys(b).length > 0);
const cursorQuery = z.object({ cursor: z.string().max(100).optional() });
const adminQuery = cursorQuery.extend({ created_via: z.enum(mediaCreators).optional() });
const itemsQuery = z.object({
  limit: z
    .string()
    .regex(/^\d{1,3}$/)
    .optional(),
});

/** Kurzbeiträge: Verwaltung (Session + CSRF) und öffentliche Routen (nur bei eingeschaltetem Bereich). */
export function notesRoutes(env: MediaRoutesEnv, db: Db) {
  const r = new Hono<Vars>();
  const { authed } = mediaViews(env, db);
  const notFound = (c: Context) =>
    c.json({ error: "not_found" }, 404, { "cache-control": "no-store" });

  const publicView = (n: Note) => ({ publicId: n.publicId, body: n.body, createdAt: n.createdAt });
  const adminView = (n: Note) => ({
    ...publicView(n),
    id: n.id,
    visibility: n.visibility,
    createdVia: n.createdVia,
    // Herkunft samt Schlüsselname (auch nach Widerruf), wie bei Medien.
    createdBy: {
      via: n.createdVia,
      ...(n.createdByTokenId && {
        tokenName:
          db
            .select({ n: aiToken.name })
            .from(aiToken)
            .where(eq(aiToken.id, n.createdByTokenId))
            .get()?.n ?? null,
      }),
    },
    draft: n.createdVia === "ai" && n.visibility === "private",
    updatedAt: n.updatedAt,
  });

  /** Seite nach (created_at, id) absteigend, wie page() der Medien. */
  function page(
    cursor: string | undefined,
    visibility: Note["visibility"] | undefined,
    via?: Note["createdVia"],
  ) {
    const cur = cursor === undefined ? undefined : decodeCursor(cursor);
    if (cur === null) return null;
    const rows = db
      .select()
      .from(note)
      .where(
        and(
          visibility ? eq(note.visibility, visibility) : undefined,
          via ? eq(note.createdVia, via) : undefined,
          cur
            ? or(lt(note.createdAt, cur.at), and(eq(note.createdAt, cur.at), lt(note.id, cur.id)))
            : undefined,
        ),
      )
      .orderBy(desc(note.createdAt), desc(note.id))
      .limit(PAGE + 1)
      .all();
    return {
      rows: rows.slice(0, PAGE),
      nextCursor: rows.length > PAGE ? encodeCursor(rows[PAGE - 1]!) : null,
    };
  }

  const own = (c: Context<Vars>) => {
    const id = c.req.param("id") ?? "";
    return UUID.test(id)
      ? db
          .select()
          .from(note)
          .where(and(eq(note.id, id), eq(note.ownerId, c.get("ownerId"))))
          .get()
      : undefined;
  };

  // ---------- Verwaltung ----------

  r.get("/notes", authed, (c) => {
    const q = adminQuery.safeParse(c.req.query());
    const res = q.success ? page(q.data.cursor, undefined, q.data.created_via) : null;
    return res
      ? c.json({
          items: res.rows.map(adminView),
          nextCursor: res.nextCursor,
          // Zähler "Entwurf von KI" wie bei den Medien.
          draftCount: db
            .select({ n: sql<number>`count(*)` })
            .from(note)
            .where(and(eq(note.createdVia, "ai"), eq(note.visibility, "private")))
            .get()!.n,
        })
      : bad(c);
  });

  r.post("/notes", authed, async (c) => {
    const body = await parse(c, createBody);
    if (!body) return bad(c);
    const now = new Date();
    const row = {
      id: crypto.randomUUID(),
      ownerId: c.get("ownerId"),
      publicId: publicId(),
      createdVia: "user" as const,
      createdByTokenId: null,
      createdAt: now,
      updatedAt: now,
      ...body,
    };
    db.insert(note).values(row).run();
    return c.json(adminView(row), 201);
  });

  r.get("/notes/:id", authed, (c) => {
    const n = own(c);
    return n ? c.json(adminView(n)) : notFound(c);
  });

  r.patch("/notes/:id", authed, async (c) => {
    const n = own(c);
    if (!n) return notFound(c);
    const body = await parse(c, patchBody);
    if (!body) return bad(c);
    db.update(note)
      .set({
        ...body,
        ...(body.visibility !== undefined &&
          body.visibility !== "private" && { createdVia: "user" as const }), // Veröffentlichen beendet den KI-Entwurf
        updatedAt: new Date(),
      })
      .where(eq(note.id, n.id))
      .run();
    // Ein gleichzeitiges DELETE kann den Beitrag nach dem Lesen entfernt haben.
    const row = db.select().from(note).where(eq(note.id, n.id)).get();
    return row ? c.json(adminView(row)) : notFound(c);
  });

  r.delete("/notes/:id", authed, (c) => {
    const n = own(c);
    if (!n) return notFound(c);
    db.delete(note).where(eq(note.id, n.id)).run();
    return c.body(null, 204);
  });

  // ---------- Öffentlich ----------

  r.get("/public/notes", (c) => {
    if (!loadSite(db).notesEnabled) return notFound(c);
    const q = cursorQuery.safeParse(c.req.query());
    const res = q.success ? page(q.data.cursor, "public") : null;
    return res ? c.json({ items: res.rows.map(publicView), nextCursor: res.nextCursor }) : bad(c);
  });

  r.get("/public/notes/:publicId", (c) => {
    const pid = c.req.param("publicId");
    const n = PUBLIC_ID.test(pid)
      ? db.select().from(note).where(eq(note.publicId, pid)).get()
      : undefined;
    if (!n || n.visibility === "private" || !loadSite(db).notesEnabled) return notFound(c);
    c.header("cache-control", "private, no-store");
    if (n.visibility !== "public") c.header("x-robots-tag", "noindex");
    return c.json({ ...publicView(n), visibility: n.visibility });
  });

  // Daten für RSS und Sitemap: nur public, neueste zuerst.
  r.get("/public/note-items", (c) => {
    const q = itemsQuery.safeParse(c.req.query());
    if (!q.success) return bad(c);
    if (!loadSite(db).notesEnabled) return notFound(c);
    const limit = Math.min(Math.max(Number(q.data.limit ?? NOTE_ITEMS_MAX), 1), NOTE_ITEMS_MAX);
    const rows = db
      .select()
      .from(note)
      .where(eq(note.visibility, "public"))
      .orderBy(desc(note.createdAt), desc(note.id))
      .limit(limit)
      .all();
    return c.json({ items: rows.map((n) => ({ ...publicView(n), updatedAt: n.updatedAt })) });
  });

  return r;
}
