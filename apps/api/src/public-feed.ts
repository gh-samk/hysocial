import { and, desc, eq, inArray, lt, lte, or, type Column } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { media, mediaFile, mediaTag, mediaTypes, note, type Db } from "@hysocial/db";
import { bad } from "./http.ts";
import type { MediaRoutesEnv } from "./media/routes.ts";
import { decodeCursor, encodeCursor, mediaViews, PAGE } from "./media/shared.ts";
import { coverUrlOf, enabledTypes, loadSite } from "./share/profile.ts";

const KINDS = [...mediaTypes, "note"] as const;
const query = z.object({
  cursor: z.string().max(100).optional(),
  types: z.string().max(100).optional(),
  around: z
    .string()
    .regex(/^[\w-]{1,64}$/)
    .optional(),
});
const FILE_VARIANTS = ["thumb", "display", "poster", "cover", "web"] as const;

/**
 * Erlaubte `types` (kommagetrennt): image, reel, video, podcast, note. Gemischter, rein chronologischer Feed aus Medien (public + ready) und Kurzbeiträgen (public, Bereich an).
 * `around=<publicId>` beginnt die erste Seite (ohne `cursor`) bei diesem Beitrag, einschließlich ihm. Ist er unbekannt oder nicht sichtbar, kommt die normale erste Seite
 * (kein Existenzorakel). Bewusst begrenzt: neuere Beiträge davor gehören nicht zur Antwort; wer dorthin will, öffnet den Feed ohne `around`.
 */
export function publicFeedRoutes(env: MediaRoutesEnv, db: Db) {
  const r = new Hono();
  const { fileUrl, previews, publicView } = mediaViews(env, db);

  r.get("/public/feed", (c) => {
    const q = query.safeParse(c.req.query());
    if (!q.success) return bad(c);
    let kinds: readonly (typeof KINDS)[number][] = KINDS;
    if (q.data.types !== undefined) {
      const parts = q.data.types.split(",");
      if (
        !parts.every((p): p is (typeof KINDS)[number] => (KINDS as readonly string[]).includes(p))
      )
        return bad(c);
      kinds = parts;
    }
    let cur = q.data.cursor === undefined ? undefined : decodeCursor(q.data.cursor);
    if (cur === null) return bad(c);

    const on = enabledTypes(db);
    const types = mediaTypes.filter((t) => kinds.includes(t) && on.includes(t));
    const withNotes = kinds.includes("note") && loadSite(db).notesEnabled;
    let inclusive = false;
    if (q.data.around && !cur) {
      const pid = q.data.around;
      const hit =
        (types.length
          ? db
              .select()
              .from(media)
              .where(
                and(
                  eq(media.publicId, pid),
                  eq(media.visibility, "public"),
                  eq(media.status, "ready"),
                  inArray(media.type, types),
                ),
              )
              .get()
          : undefined) ??
        (withNotes
          ? db
              .select()
              .from(note)
              .where(and(eq(note.publicId, pid), eq(note.visibility, "public")))
              .get()
          : undefined);
      if (hit) {
        cur = { at: hit.createdAt, id: hit.id };
        inclusive = true;
      }
    }
    const after = (at: Column, id: Column) =>
      cur ? or(lt(at, cur.at), and(eq(at, cur.at), (inclusive ? lte : lt)(id, cur.id))) : undefined;

    const mediaRows = types.length
      ? db
          .select()
          .from(media)
          .where(
            and(
              eq(media.visibility, "public"),
              eq(media.status, "ready"),
              inArray(media.type, types),
              after(media.createdAt, media.id),
            ),
          )
          .orderBy(desc(media.createdAt), desc(media.id))
          .limit(PAGE + 1)
          .all()
      : [];
    const noteRows = withNotes
      ? db
          .select()
          .from(note)
          .where(and(eq(note.visibility, "public"), after(note.createdAt, note.id)))
          .orderBy(desc(note.createdAt), desc(note.id))
          .limit(PAGE + 1)
          .all()
      : [];

    // Beide Quellen sind je (created_at, id) absteigend sortiert; die ersten PAGE+1 der Mischung liegen in den ersten PAGE+1 jeder Quelle.
    const merged = [
      ...mediaRows.map((m) => ({ kind: "media" as const, row: m })),
      ...noteRows.map((n) => ({ kind: "note" as const, row: n })),
    ].sort(
      (a, b) =>
        b.row.createdAt.getTime() - a.row.createdAt.getTime() ||
        (a.row.id < b.row.id ? 1 : a.row.id > b.row.id ? -1 : 0),
    );
    const items = merged.slice(0, PAGE);

    const picked = items.flatMap((i) => (i.kind === "media" ? [i.row] : []));
    const prev = previews(picked);
    const tags = picked.length
      ? db
          .select({ mediaId: mediaTag.mediaId, tag: mediaTag.tag })
          .from(mediaTag)
          .where(
            inArray(
              mediaTag.mediaId,
              picked.map((m) => m.id),
            ),
          )
          .orderBy(mediaTag.tag)
          .all()
      : [];
    // Folge ohne eigenes Cover zeigt das Podcast-Cover der Instanz (serverseitig aufgelöst, kein Client baut die Regel nach).
    const fallbackCover = picked.some((m) => m.type === "podcast")
      ? coverUrlOf(new URL(env.APP_URL).origin, loadSite(db).coverKey)
      : null;
    const files = picked.length
      ? db
          .select({ mediaId: mediaFile.mediaId, variant: mediaFile.variant })
          .from(mediaFile)
          .where(
            and(
              inArray(
                mediaFile.mediaId,
                picked.map((m) => m.id),
              ),
              inArray(mediaFile.variant, [...FILE_VARIANTS]),
            ),
          )
          .all()
      : [];
    // Nur Varianten, die es gibt; nie original, nie Storage-Keys. Links nur aus APP_URL (fileUrl).
    const urlsOf = (m: (typeof picked)[number]) => {
      const have = new Set(files.filter((f) => f.mediaId === m.id).map((f) => f.variant));
      const want =
        m.type === "image"
          ? (["thumb", "display"] as const)
          : m.type === "podcast"
            ? (["cover", "web"] as const)
            : (["poster", "web"] as const);
      return Object.fromEntries(
        want
          .filter((v) => have.has(v))
          .map((v) => [v === "web" ? "play" : v, fileUrl(m.publicId, v, false)]),
      );
    };

    return c.json({
      items: items.map((i) => {
        if (i.kind === "note")
          return {
            kind: "note",
            publicId: i.row.publicId,
            body: i.row.body,
            createdAt: i.row.createdAt,
          };
        const urls = urlsOf(i.row);
        const own = i.row.type === "podcast" ? (urls.cover ?? null) : null;
        const cover = own ?? fallbackCover;
        const view = publicView(i.row, prev.get(i.row.id) ?? null);
        return {
          kind: "media",
          ...view,
          ...(i.row.type === "podcast" && {
            previewUrl: cover,
            coverUrl: cover,
            coverIsFallback: own === null && cover !== null,
          }),
          tags: tags.filter((t) => t.mediaId === i.row.id).map((t) => t.tag),
          urls,
        };
      }),
      nextCursor: merged.length > PAGE ? encodeCursor(items[PAGE - 1]!.row) : null,
    });
  });

  return r;
}
