import type { APIRoute } from "astro";
import { sitemapXml } from "../lib/seo.ts";
import { publicAll, siteOrigin } from "../lib/server.ts";

// Nur die öffentliche Liste (public + ready) fließt ein; die API filtert, hier gibt es keinen zweiten Weg zu Beiträgen.
export const GET: APIRoute = async ({ url }) => {
  const origin = siteOrigin();
  const items = origin ? await publicAll() : null;
  if (!origin || !items) return new Response("unavailable", { status: 503 });
  const p = url.searchParams.get("page");
  const body = sitemapXml(origin, items, p === null ? undefined : Number(p));
  return body
    ? new Response(body, { headers: { "content-type": "application/xml; charset=utf-8" } })
    : new Response("not found", { status: 404 });
};
