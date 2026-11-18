import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { media, mediaFile, type Db } from "@hysocial/db";
import { bad } from "../http.ts";
import { canView, PUBLIC_ID } from "../media/domain.ts";
import type { MediaRoutesEnv } from "../media/routes.ts";
import { mediaViews } from "../media/shared.ts";
import { loadSite } from "./profile.ts";

// Dieselben Maße wie EMBED_SIZE in apps/web/src/lib/share.ts (die API kennt das Web-Paket nicht).
const SIZE = {
  video: { width: 560, height: 315 },
  reel: { width: 315, height: 560 },
  image: { width: 560, height: 420 },
  podcast: { width: 560, height: 200 },
} as const;
const THUMB = { image: "thumb", video: "poster", reel: "poster", podcast: "cover" } as const;
const FRAME_TITLE = { de: "Eingebetteter Beitrag: ", en: "Embedded post: " } as const;
const MAX_DIM = 10_000;

const escapeAttr = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const dim = z.coerce.number().int().min(1).max(MAX_DIM).optional();
const query = z.object({
  url: z.string().max(2048),
  format: z.string().optional(),
  maxwidth: dim,
  maxheight: dim,
});

/** Verkleinert (nie vergrößert) auf maxwidth/maxheight, Seitenverhältnis bleibt. */
function fit(w: number, h: number, maxw = Infinity, maxh = Infinity) {
  const k = Math.min(1, maxw / w, maxh / h);
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

export function oembedRoutes(env: MediaRoutesEnv, db: Db) {
  const r = new Hono();
  const origin = new URL(env.APP_URL).origin; // Links nie aus dem Host-Header
  const { fileUrl } = mediaViews(env, db);
  const notFound = (c: Parameters<typeof bad>[0]) =>
    c.json({ error: "not_found" }, 404, { "cache-control": "no-store" });

  r.get("/oembed", (c) => {
    const q = query.safeParse(c.req.query());
    if (!q.success) return bad(c);
    if (q.data.format !== undefined && q.data.format !== "json")
      return c.json({ error: "not_implemented" }, 501);

    // Die url wird nie abgerufen, nur geparst: gleicher Ursprung wie APP_URL und genau /p/<publicId>.
    let id: string | undefined;
    try {
      const u = new URL(q.data.url);
      if (u.origin === origin && !u.username && !u.password)
        id = /^\/p\/([^/]+)$/.exec(u.pathname)?.[1];
    } catch {
      // keine gültige URL: bleibt 404
    }
    const site = loadSite(db);
    if (!id || !PUBLIC_ID.test(id) || site.embedPolicy === "off") return notFound(c);

    const m = db.select().from(media).where(eq(media.publicId, id)).get();
    // Nur public/unlisted und fertig: ohne Besitzer und ohne Passwort-Freigabe.
    if (!m || !canView(m, null, false)) return notFound(c);

    const { width, height } = fit(
      SIZE[m.type].width,
      SIZE[m.type].height,
      q.data.maxwidth,
      q.data.maxheight,
    );
    const title = m.title?.trim() || "";
    const html = `<iframe src="${escapeAttr(`${origin}/embed/${m.publicId}`)}" title="${escapeAttr(
      FRAME_TITLE[site.language] + title,
    )}" width="${width}" height="${height}" loading="lazy" allowfullscreen></iframe>`;
    const thumb = db
      .select()
      .from(mediaFile)
      .where(and(eq(mediaFile.mediaId, m.id), eq(mediaFile.variant, THUMB[m.type])))
      .get();
    const main =
      m.type === "image"
        ? db
            .select()
            .from(mediaFile)
            .where(and(eq(mediaFile.mediaId, m.id), eq(mediaFile.variant, "display")))
            .get()
        : undefined;

    return c.json({
      version: "1.0",
      type: m.type === "image" ? "photo" : "video",
      title,
      provider_name: site.title,
      provider_url: origin,
      html,
      width,
      height,
      ...(m.type === "image" && main && { url: fileUrl(m.publicId, "display", false) }),
      ...(thumb?.width &&
        thumb.height && {
          thumbnail_url: fileUrl(m.publicId, thumb.variant, false),
          thumbnail_width: thumb.width,
          thumbnail_height: thumb.height,
        }),
    });
  });

  return r;
}
