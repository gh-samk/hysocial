import { and, asc, desc, eq, gte, lt, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Env } from "@hysocial/config";
import {
  collection,
  collectionItem,
  dayKey,
  media,
  mediaFile,
  mediaStatuses,
  mediaTag,
  mediaTypes,
  mediaVisibilities,
  note,
  noteStatDaily,
  reindexMedia,
  statDaily,
  type Db,
} from "@hysocial/db";
import type { Storage } from "@hysocial/storage";
import { compactPositions } from "../collections.ts";
import { publicId } from "../media/domain.ts";
import { removeMedia } from "../media/remove.ts";
import { decodeCursor, encodeCursor, UUID } from "../media/shared.ts";
import { normalizeNote, NOTE_MAX_CHARS } from "../notes-domain.ts";
import { buildMatchQuery } from "../share/domain.ts";
import { loadSite, enabledTypes } from "../share/profile.ts";
import { ToolError } from "./errors.ts";
import type { AiToken } from "./tokens.ts";
import {
  checkMeta,
  SMALL_MAX_BYTES,
  uploadFinish,
  uploadSmall,
  uploadStart,
  type McpUploadEnv,
} from "./upload.ts";

type Media = typeof media.$inferSelect;

export type Ctx = {
  db: Db;
  env: McpUploadEnv & Pick<Env, "DATA_DIR">;
  storage: Storage;
  token: AiToken;
  version: string;
};
export type ToolResult = { data: unknown; meta?: Record<string, unknown> };
export type Tool = {
  name: string;
  scope: AiToken["scope"];
  description: string;
  schema: z.ZodType;
  run: (args: never, ctx: Ctx) => ToolResult | Promise<ToolResult>;
};

const MAX_COLLECTION_ITEMS = 500;
const MAX_COLLECTIONS = 500; // Obergrenze je Besitzer für create_collection, damit die Listen ohne Seiten klein bleiben
const PAGE_MAX = 50;

const id = z.string().regex(UUID);
const tags = z.array(z.string().max(100)).max(50);
const mediaMeta = {
  title: z.string().trim().max(200).optional(),
  description: z.string().trim().max(5000).optional(),
  tags: tags.optional(),
};
const podcastMeta = {
  season: z.int().min(1).max(9999).optional(),
  episode: z.int().min(1).max(9999).optional(),
  explicit: z.boolean().optional(),
};
const limit = z.int().min(1).max(PAGE_MAX).default(20);
const filename = z.string().min(1).max(255);

const iso = (d: Date | null) => d?.toISOString() ?? null;
const view = (m: Media) => ({
  id: m.id,
  publicId: m.publicId,
  type: m.type,
  title: m.title,
  description: m.description,
  visibility: m.visibility,
  status: m.status,
  createdVia: m.createdVia,
  hasPassword: m.passwordHash !== null, // der Hash selbst verlässt die Instanz nie
  durationMs: m.durationMs,
  sizeBytes: m.sizeBytes,
  season: m.season,
  episode: m.episode,
  explicit: m.explicit,
  createdAt: iso(m.createdAt),
  publishedAt: iso(m.publishedAt),
});
const noteView = (n: typeof note.$inferSelect) => ({
  id: n.id,
  publicId: n.publicId,
  body: n.body,
  visibility: n.visibility,
  createdAt: iso(n.createdAt),
});

// Veröffentlichen beendet den KI-Entwurf dauerhaft (createdVia wird "user"), spätere Privatstellung macht ihn nicht wieder änderbar.
const isAiDraft = (m: Media) => m.createdVia === "ai" && m.visibility === "private";

function tool<S extends z.ZodType>(
  name: string,
  scope: Tool["scope"],
  description: string,
  schema: S,
  run: (args: z.output<S>, ctx: Ctx) => ToolResult | Promise<ToolResult>,
): Tool {
  return { name, scope, description, schema, run: run as Tool["run"] };
}

const ownMedia = (c: Ctx, mid: string) => {
  const m = c.db
    .select()
    .from(media)
    .where(and(eq(media.id, mid), eq(media.ownerId, c.token.ownerId)))
    .get();
  if (!m) throw new ToolError("not_found");
  return m;
};
const tagsOf = (db: Db, mid: string) =>
  db
    .select({ tag: mediaTag.tag })
    .from(mediaTag)
    .where(eq(mediaTag.mediaId, mid))
    .orderBy(mediaTag.tag)
    .all()
    .map((t) => t.tag);
const ownCollection = (c: Ctx, cid: string) => {
  const col = c.db
    .select()
    .from(collection)
    .where(and(eq(collection.id, cid), eq(collection.ownerId, c.token.ownerId)))
    .get();
  if (!col) throw new ToolError("not_found");
  return col;
};
const ownNote = (c: Ctx, nid: string) => {
  const n = c.db
    .select()
    .from(note)
    .where(and(eq(note.id, nid), eq(note.ownerId, c.token.ownerId)))
    .get();
  if (!n) throw new ToolError("not_found");
  return n;
};

/** Nach (created_at, id) absteigend mit Cursor, wie die Listen der Verwaltung. */
function paged<T extends { createdAt: Date; id: string }>(
  rows: (cur: { at: Date; id: string } | undefined) => T[],
  cursor: string | undefined,
  size: number,
) {
  const cur = cursor === undefined ? undefined : decodeCursor(cursor);
  if (cur === null) throw new ToolError("invalid_arguments");
  const got = rows(cur);
  const items = got.slice(0, size);
  return { items, nextCursor: got.length > size ? encodeCursor(items[size - 1]!) : null };
}

/** Wie PATCH /api/media/:id, ohne Sichtbarkeit und Passwort; `draftOnly` beschränkt auf Entwürfe von KI. */
function updateMeta(
  c: Ctx,
  a: {
    id: string;
    title?: string;
    description?: string;
    tags?: string[];
    season?: number;
    episode?: number;
    explicit?: boolean;
  },
  draftOnly: boolean,
): ToolResult {
  const m = ownMedia(c, a.id);
  if (draftOnly && !isAiDraft(m)) throw new ToolError("not_a_draft", true);
  if (
    ![a.title, a.description, a.tags, a.season, a.episode, a.explicit].some((v) => v !== undefined)
  )
    throw new ToolError("invalid_arguments");
  const checked = checkMeta(m.type, a); // wirft bei ungültigen Tags oder Podcast-Feldern an anderen Arten
  const t = a.tags === undefined ? undefined : checked;
  c.db.transaction((tx) => {
    tx.update(media)
      .set({
        title: a.title ?? m.title,
        description: a.description ?? m.description,
        season: a.season ?? m.season,
        episode: a.episode ?? m.episode,
        explicit: a.explicit ?? m.explicit,
        updatedAt: new Date(),
      })
      .where(eq(media.id, m.id))
      .run();
    if (t) {
      tx.delete(mediaTag).where(eq(mediaTag.mediaId, m.id)).run();
      if (t.length)
        tx.insert(mediaTag)
          .values(t.map((tag) => ({ mediaId: m.id, ownerId: m.ownerId, tag })))
          .run();
    }
    reindexMedia(tx, m.id);
  });
  return { data: view(ownMedia(c, m.id)), meta: { type: m.type } };
}

/** Sammlungen anfassen: mit Stufe draft nur Entwürfe von KI und private Sammlungen. */
function collectionEdit(c: Ctx, collectionId: string, mediaId: string) {
  const col = ownCollection(c, collectionId);
  const m = ownMedia(c, mediaId);
  if (c.token.scope !== "publish" && (!isAiDraft(m) || col.visibility !== "private"))
    throw new ToolError("not_a_draft", true);
  return { col, m };
}

export const TOOLS: Tool[] = [
  // ---------- Lesen ----------
  tool(
    "get_profile",
    "read",
    "Return the public profile of this instance: title, bio, links, language and which content types are on.",
    z.strictObject({}),
    (_a, c) => {
      const s = loadSite(c.db);
      return {
        data: {
          title: s.title,
          description: s.description,
          author: s.author,
          category: s.category,
          language: s.language,
          explicit: s.explicit,
          bio: s.bio,
          links: s.links,
          theme: s.theme,
          enabledTypes: [...enabledTypes(c.db), ...(s.notesEnabled ? ["note"] : [])],
        },
      };
    },
  ),
  tool(
    "list_media",
    "read",
    "List media items of the owner, newest first, with optional filters. Returns metadata only, never file contents or URLs.",
    z.strictObject({
      type: z.enum(mediaTypes).optional(),
      status: z.enum(mediaStatuses).optional(),
      visibility: z.enum(mediaVisibilities).optional(),
      createdVia: z.enum(["user", "ai"]).optional(),
      cursor: z.string().max(100).optional(),
      limit,
    }),
    (a, c) => {
      const where = [
        eq(media.ownerId, c.token.ownerId),
        a.type && eq(media.type, a.type),
        a.status && eq(media.status, a.status),
        a.visibility && eq(media.visibility, a.visibility),
        a.createdVia && eq(media.createdVia, a.createdVia),
      ].filter((w): w is SQL => !!w);
      const res = paged(
        (cur) =>
          c.db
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
            .limit(a.limit + 1)
            .all(),
        a.cursor,
        a.limit,
      );
      return {
        data: { items: res.items.map(view), nextCursor: res.nextCursor },
        meta: { count: res.items.length },
      };
    },
  ),
  tool(
    "get_media",
    "read",
    "Get one media item by id with its tags and the list of stored file variants (names and sizes only).",
    z.strictObject({ id }),
    (a, c) => {
      const m = ownMedia(c, a.id);
      const files = c.db.select().from(mediaFile).where(eq(mediaFile.mediaId, m.id)).all();
      return {
        data: {
          ...view(m),
          tags: tagsOf(c.db, m.id),
          files: files.map((f) => ({
            variant: f.variant,
            mime: f.mime,
            sizeBytes: f.sizeBytes,
            width: f.width,
            height: f.height,
          })),
        },
      };
    },
  ),
  tool(
    "list_notes",
    "read",
    "List the owner's short text posts (notes), newest first.",
    z.strictObject({ cursor: z.string().max(100).optional(), limit }),
    (a, c) => {
      const res = paged(
        (cur) =>
          c.db
            .select()
            .from(note)
            .where(
              and(
                eq(note.ownerId, c.token.ownerId),
                cur
                  ? or(
                      lt(note.createdAt, cur.at),
                      and(eq(note.createdAt, cur.at), lt(note.id, cur.id)),
                    )
                  : undefined,
              ),
            )
            .orderBy(desc(note.createdAt), desc(note.id))
            .limit(a.limit + 1)
            .all(),
        a.cursor,
        a.limit,
      );
      return {
        data: { items: res.items.map(noteView), nextCursor: res.nextCursor },
        meta: { count: res.items.length },
      };
    },
  ),
  tool(
    "get_note",
    "read",
    "Get one short text post (note) by id.",
    z.strictObject({ id }),
    (a, c) => ({ data: noteView(ownNote(c, a.id)) }),
  ),
  tool(
    "list_collections",
    "read",
    "List the owner's collections with their item counts.",
    z.strictObject({}),
    (_a, c) => {
      const rows = c.db
        .select()
        .from(collection)
        .where(eq(collection.ownerId, c.token.ownerId))
        .orderBy(asc(collection.createdAt), asc(collection.id))
        .all();
      return {
        data: {
          items: rows.map((col) => ({
            id: col.id,
            title: col.title,
            description: col.description,
            visibility: col.visibility,
            itemCount: c.db
              .select({ n: sql<number>`count(*)` })
              .from(collectionItem)
              .where(eq(collectionItem.collectionId, col.id))
              .get()!.n,
          })),
        },
        meta: { count: rows.length },
      };
    },
  ),
  tool(
    "get_collection",
    "read",
    "Get one collection by id with its ordered media items.",
    z.strictObject({ id }),
    (a, c) => {
      const col = ownCollection(c, a.id);
      const items = c.db
        .select({ m: media })
        .from(collectionItem)
        .innerJoin(media, eq(media.id, collectionItem.mediaId))
        .where(eq(collectionItem.collectionId, col.id))
        .orderBy(asc(collectionItem.position))
        .all()
        .map((x) => view(x.m));
      return {
        data: {
          id: col.id,
          title: col.title,
          description: col.description,
          visibility: col.visibility,
          items,
        },
      };
    },
  ),
  tool(
    "get_stats",
    "read",
    "Get anonymous view and play totals for the last N days plus the five most viewed items.",
    z.strictObject({
      days: z.int().min(1).max(365).default(30),
      type: z.enum([...mediaTypes, "note"]).optional(),
    }),
    (a, c) => {
      const from = dayKey(new Date(Date.now() - (a.days - 1) * 86_400_000));
      const views = sql<number>`coalesce(sum(${statDaily.views}), 0)`.mapWith(Number);
      const plays = sql<number>`coalesce(sum(${statDaily.plays}), 0)`.mapWith(Number);
      const mediaWhere = and(
        eq(media.ownerId, c.token.ownerId),
        gte(statDaily.day, from),
        a.type && a.type !== "note" ? eq(media.type, a.type) : undefined,
      );
      const noteViews = sql<number>`coalesce(sum(${noteStatDaily.views}), 0)`.mapWith(Number);
      const total = { views: 0, plays: 0 };
      let top: { id: string; type: string; title: string; views: number; plays: number }[] = [];
      if (a.type !== "note") {
        const t = c.db
          .select({ views, plays })
          .from(statDaily)
          .innerJoin(media, eq(media.id, statDaily.mediaId))
          .where(mediaWhere)
          .get()!;
        total.views += t.views;
        total.plays += t.plays;
        top = c.db
          .select({ id: media.id, type: media.type, title: media.title, views, plays })
          .from(statDaily)
          .innerJoin(media, eq(media.id, statDaily.mediaId))
          .where(mediaWhere)
          .groupBy(media.id)
          .orderBy(desc(views), desc(plays))
          .limit(5)
          .all();
      }
      if (a.type === undefined || a.type === "note")
        total.views += c.db
          .select({ v: noteViews })
          .from(noteStatDaily)
          .innerJoin(note, eq(note.id, noteStatDaily.noteId))
          .where(and(eq(note.ownerId, c.token.ownerId), gte(noteStatDaily.day, from)))
          .get()!.v;
      return { data: { days: a.days, total, top } };
    },
  ),
  tool(
    "search",
    "read",
    "Search the owner's public, published media by title, description and tags. Private drafts are not indexed.",
    z.strictObject({ q: z.string().min(1).max(200) }),
    (a, c) => {
      const match = buildMatchQuery(a.q);
      if (!match) return { data: { items: [] }, meta: { count: 0 } };
      const rows = c.db
        .select()
        .from(media)
        .where(
          and(
            eq(media.ownerId, c.token.ownerId),
            sql`${media.id} in (select media_id from search_idx where search_idx match ${match})`,
          ),
        )
        .orderBy(desc(media.createdAt), desc(media.id))
        .limit(20)
        .all();
      return { data: { items: rows.map(view) }, meta: { count: rows.length } };
    },
  ),
  tool(
    "instance_info",
    "read",
    "Describe this instance: app version, active content types, size limits, storage use and the permission level of the current key.",
    z.strictObject({}),
    (_a, c) => {
      const s = loadSite(c.db);
      const use = c.db
        .select({
          files: sql<number>`count(*)`,
          bytes: sql<number>`coalesce(sum(${mediaFile.sizeBytes}), 0)`,
        })
        .from(mediaFile)
        .get()!;
      return {
        data: {
          version: c.version,
          scope: c.token.scope,
          enabledTypes: [...enabledTypes(c.db), ...(s.notesEnabled ? ["note"] : [])],
          limits: {
            maxUploadBytes: c.env.MAX_UPLOAD_MB * 1024 * 1024,
            smallUploadBytes: Math.min(SMALL_MAX_BYTES, c.env.MAX_UPLOAD_MB * 1024 * 1024),
            noteMaxChars: NOTE_MAX_CHARS,
            maxTags: 10,
          },
          storage: use,
        },
      };
    },
  ),

  // ---------- Entwürfe schreiben ----------
  tool(
    "create_note",
    "draft",
    `Create a private draft short text post (note), at most ${NOTE_MAX_CHARS} characters, plain text.`,
    z.strictObject({ text: z.string().min(1).max(2000) }),
    (a, c) => {
      const body = normalizeNote(a.text);
      if (!body) throw new ToolError("invalid_arguments");
      const now = new Date();
      const row = c.db
        .insert(note)
        .values({
          id: crypto.randomUUID(),
          ownerId: c.token.ownerId,
          publicId: publicId(),
          body,
          visibility: "private",
          createdVia: "ai",
          createdByTokenId: c.token.id,
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();
      return { data: noteView(row), meta: { chars: [...body].length } };
    },
  ),
  tool(
    "update_draft_metadata",
    "draft",
    "Change title, description or tags of a private draft that an AI agent created. Other items are refused.",
    z.strictObject({ id, ...mediaMeta }),
    (a, c) => updateMeta(c, a, true),
  ),
  tool(
    "create_collection",
    "draft",
    "Create a private collection. Visibility cannot be set with this tool.",
    z.strictObject({
      title: z.string().trim().min(1).max(200),
      description: z.string().trim().max(5000).optional(),
    }),
    (a, c) => {
      const have = c.db
        .select({ n: sql<number>`count(*)` })
        .from(collection)
        .where(eq(collection.ownerId, c.token.ownerId))
        .get()!.n;
      if (have >= MAX_COLLECTIONS) throw new ToolError("collection_limit", true);
      const now = new Date();
      const row = c.db
        .insert(collection)
        .values({
          id: crypto.randomUUID(),
          ownerId: c.token.ownerId,
          publicId: publicId(),
          title: a.title,
          description: a.description ?? "",
          visibility: "private",
          createdAt: now,
          updatedAt: now,
        })
        .returning()
        .get();
      return { data: { id: row.id, title: row.title, visibility: row.visibility } };
    },
  ),
  tool(
    "add_to_collection",
    "draft",
    "Append a media item to a collection. With the draft level only AI drafts and private collections are allowed.",
    z.strictObject({ collectionId: id, mediaId: id }),
    (a, c) => {
      const { col, m } = collectionEdit(c, a.collectionId, a.mediaId);
      const rows = c.db
        .select({ mediaId: collectionItem.mediaId, position: collectionItem.position })
        .from(collectionItem)
        .where(eq(collectionItem.collectionId, col.id))
        .all();
      if (rows.some((r) => r.mediaId === m.id)) return { data: { added: false } };
      if (rows.length >= MAX_COLLECTION_ITEMS) throw new ToolError("collection_full");
      c.db.transaction((tx) => {
        tx.insert(collectionItem)
          .values({
            collectionId: col.id,
            mediaId: m.id,
            ownerId: col.ownerId,
            position: rows.length,
          })
          .run();
        tx.update(collection).set({ updatedAt: new Date() }).where(eq(collection.id, col.id)).run();
      });
      return { data: { added: true } };
    },
  ),
  tool(
    "remove_from_collection",
    "draft",
    "Remove a media item from a collection (the item itself stays). With the draft level only AI drafts and private collections are allowed.",
    z.strictObject({ collectionId: id, mediaId: id }),
    (a, c) => {
      const { col, m } = collectionEdit(c, a.collectionId, a.mediaId);
      const removed = c.db.transaction((tx) => {
        const n = tx
          .delete(collectionItem)
          .where(and(eq(collectionItem.collectionId, col.id), eq(collectionItem.mediaId, m.id)))
          .run().changes;
        compactPositions(tx, col.id);
        tx.update(collection).set({ updatedAt: new Date() }).where(eq(collection.id, col.id)).run();
        return n;
      });
      return { data: { removed: removed > 0 } };
    },
  ),
  tool(
    "upload_media_small",
    "draft",
    `Upload a small file (at most ${SMALL_MAX_BYTES / 1024 / 1024} MB after decoding) as base64. The item is created as a private draft and processed like any manual upload. Podcast items accept season, episode and explicit.`,
    z.strictObject({
      type: z.enum(mediaTypes),
      filename,
      mimeType: z
        .string()
        .max(100)
        .regex(/^[\w.+-]+\/[\w.+-]+$/),
      dataBase64: z.string().min(1).max(8_000_000),
      ...mediaMeta,
      ...podcastMeta,
    }),
    async (a, c) => {
      const r = await uploadSmall(c.env, c.db, c.token, a);
      return {
        data: { id: r.id, publicId: r.publicId, status: "processing", visibility: "private" },
        meta: { type: a.type, bytes: r.size },
      };
    },
  ),
  tool(
    "upload_media_start",
    "draft",
    "Start a large upload. Returns an upload URL (valid for 15 minutes, for exactly this size, usable once with the same bearer key via HTTP PUT with the raw bytes) and an upload id for upload_media_finish.",
    z.strictObject({ type: z.enum(mediaTypes), filename, size: z.int().min(12) }),
    async (a, c) => ({
      data: await uploadStart(c.env, c.db, c.token, a),
      meta: { type: a.type, bytes: a.size },
    }),
  ),
  tool(
    "upload_media_finish",
    "draft",
    "Finish a large upload after the PUT succeeded: sets optional metadata and queues processing. The item stays a private draft.",
    z.strictObject({ uploadId: id, ...mediaMeta, ...podcastMeta }),
    async (a, c) => ({ data: await uploadFinish(c.env, c.db, c.token, a) }),
  ),

  // ---------- Veröffentlichen ----------
  tool(
    "publish_media",
    "publish",
    "Set the visibility of a media item to public, unlisted or private. Password-protected items are refused.",
    z.strictObject({ id, visibility: z.enum(["public", "unlisted", "private"]) }),
    (a, c) => {
      const m = ownMedia(c, a.id);
      if (m.visibility === "password") throw new ToolError("password_protected", true);
      c.db.transaction((tx) => {
        tx.update(media)
          .set({
            visibility: a.visibility,
            ...(a.visibility !== "private" && { createdVia: "user" as const }),
            updatedAt: new Date(),
          })
          .where(eq(media.id, m.id))
          .run();
        reindexMedia(tx, m.id);
      });
      return { data: view(ownMedia(c, m.id)), meta: { visibility: a.visibility } };
    },
  ),
  tool(
    "update_media_metadata",
    "publish",
    "Change title, description, tags and (for podcasts) season, episode and explicit of any media item of the owner.",
    z.strictObject({ id, ...mediaMeta, ...podcastMeta }),
    (a, c) => updateMeta(c, a, false),
  ),
  tool(
    "delete_media",
    "draft",
    "Permanently delete a media item and its files; there is no trash, so confirm must be true. The draft level may only delete AI drafts.",
    z.strictObject({ id, confirm: z.literal(true) }),
    async (a, c) => {
      const m = ownMedia(c, a.id);
      if (c.token.scope !== "publish" && !isAiDraft(m)) throw new ToolError("not_a_draft", true);
      await removeMedia(c.env, c.db, c.storage, m);
      return { data: { deleted: true }, meta: { type: m.type } };
    },
  ),
  tool(
    "delete_note",
    "publish",
    "Permanently delete a short text post (note).",
    z.strictObject({ id }),
    (a, c) => {
      c.db
        .delete(note)
        .where(eq(note.id, ownNote(c, a.id).id))
        .run();
      return { data: { deleted: true } };
    },
  ),
];
