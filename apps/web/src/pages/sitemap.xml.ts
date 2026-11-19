import type { APIRoute } from "astro";
import { sitemapXml } from "../lib/seo.ts";
import { publicAll, publicCollections, siteOrigin } from "../lib/server.ts";

// Nur die öffentlichen Listen (Beiträge public + ready, Sammlungen public) fließen ein; die API filtert, hier gibt es keinen zweiten Weg.
export const GET: APIRoute = async ({ url }) => {
  const origin = siteOrigin();
  const items = origin ? await publicAll() : null;
  const cols = items ? (await publicCollections()).data : null;
  if (!origin || !items || !cols) return new Response("unavailable", { status: 503 });
  const p = url.searchParams.get("page");
  const body = sitemapXml(origin, items, p === null ? undefined : Number(p), cols.items);
  return body
    ? new Response(body, {
        headers: {
          "content-type": "application/xml; charset=utf-8",
          "cache-control": "public, max-age=300",
        },
      })
    : new Response("not found", { status: 404 });
};
