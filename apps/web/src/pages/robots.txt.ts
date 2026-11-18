import type { APIRoute } from "astro";
import { robotsTxt } from "../lib/seo.ts";
import { siteOrigin } from "../lib/server.ts";

export const GET: APIRoute = () => {
  const origin = siteOrigin();
  return origin
    ? new Response(robotsTxt(origin), { headers: { "content-type": "text/plain; charset=utf-8" } })
    : new Response("APP_URL fehlt", { status: 503 });
};
