import { createHash } from "node:crypto";
import { channelFor, notesRssXml, rssXml } from "./feed.ts";
import type { MediaType } from "./media.ts";
import { publicFeedItems, publicNoteItems, publicSite, siteOrigin } from "./server.ts";

/** Feed-Antwort mit ETag aus dem Inhalt; 304 bei passendem If-None-Match. Ohne APP_URL oder bei API-Fehler 503. */
export async function feedResponse(
  request: Request,
  source: { type?: MediaType; collectionId?: string },
): Promise<Response> {
  const origin = siteOrigin();
  if (!origin) return new Response("unavailable", { status: 503 });
  const [site, feed] = await Promise.all([
    publicSite(),
    publicFeedItems({
      ...(source.type && { type: source.type }),
      ...(source.collectionId && { collection: source.collectionId }),
    }),
  ]);
  if (feed.status === 404) return new Response("not found", { status: 404 });
  if (!site.data || !feed.data) return new Response("unavailable", { status: 503 });
  return rssResponse(
    request,
    rssXml(origin, channelFor(origin, site.data, source, feed.data), feed.data.items),
  );
}

/** Feed der Gedanken; 404, wenn der Bereich abgeschaltet ist. */
export async function notesFeedResponse(request: Request): Promise<Response> {
  const origin = siteOrigin();
  if (!origin) return new Response("unavailable", { status: 503 });
  const [site, notes] = await Promise.all([publicSite(), publicNoteItems()]);
  if (notes.status === 404) return new Response("not found", { status: 404 });
  if (!site.data || !notes.data) return new Response("unavailable", { status: 503 });
  return rssResponse(request, notesRssXml(origin, site.data, notes.data.items));
}

/** RSS-Antwort mit ETag aus dem Inhalt; 304 bei passendem If-None-Match. */
function rssResponse(request: Request, body: string): Response {
  const etag = `"${createHash("sha256").update(body).digest("base64url").slice(0, 27)}"`;
  const headers = {
    etag,
    "cache-control": "public, max-age=300",
    "content-type": "application/rss+xml; charset=utf-8",
  };
  const sent = (request.headers.get("if-none-match") ?? "")
    .split(",")
    .map((v) => v.trim().replace(/^W\//, ""));
  return sent.includes(etag) || sent.includes("*")
    ? new Response(null, { status: 304, headers })
    : new Response(body, { headers });
}
