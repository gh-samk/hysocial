import { createHash } from "node:crypto";
import { channelFor, rssXml } from "./feed.ts";
import type { MediaType } from "./media.ts";
import { publicFeedItems, publicSite, siteOrigin } from "./server.ts";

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
  const body = rssXml(origin, channelFor(origin, site.data, source, feed.data), feed.data.items);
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
