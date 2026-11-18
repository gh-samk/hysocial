import type { APIRoute } from "astro";
import { TYPE_BY_SLUG } from "../../lib/feed.ts";
import { feedResponse } from "../../lib/feedRoute.ts";

// Typ-Feeds (images, reels, videos, podcasts) und Sammlungs-Feeds (Präfix c- plus öffentliche ID); alles andere 404.
export const GET: APIRoute = ({ request, params }) => {
  const slug = params.slug ?? "";
  const type = Object.hasOwn(TYPE_BY_SLUG, slug) ? TYPE_BY_SLUG[slug] : undefined;
  if (type) return feedResponse(request, { type });
  const id = /^c-([a-z2-7]{16})$/.exec(slug)?.[1];
  return id
    ? feedResponse(request, { collectionId: id })
    : new Response("not found", { status: 404 });
};
