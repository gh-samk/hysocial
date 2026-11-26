# Sharing, feeds, embedding and search

## Visibility

Every post is `public`, `link only`, `password` or `private`. Public posts appear in lists, feeds, search and the sitemap. "Link only" is reachable by address but listed nowhere and carries `noindex`. Password-protected posts need an unlock in the browser (cookie, 12 hours). Private posts are visible only to the owner; for others the instance answers exactly as for an unknown address (neutral page, no hint whether the post exists).

## Feeds

Public posts only, newest 50:

| Feed                  | Address                                                                         |
| --------------------- | ------------------------------------------------------------------------------- |
| All posts             | `/feed.xml`                                                                     |
| Per type              | `/feed/images.xml`, `/feed/reels.xml`, `/feed/videos.xml`, `/feed/podcasts.xml` |
| Per public collection | `/feed/c-<id>.xml`                                                              |
| Tweets                | `/feed/notes.xml` (only while the area is on)                                   |

The addresses are listed in the admin area under "Sharing and feeds" and in the page head (autodiscovery).

**Podcast app:** enter `/feed/podcasts.xml` as the feed address. For directories such as Apple Podcasts the instance needs a name, description and a public cover of at least 1400 pixels under "Share". Whether the feed passes the directories' checks has not yet been verified with their validators (see [Status](../../README.en.md#status-and-known-limits)).

## Embedding

- On every public post page and for "Link only" posts, "Share" opens a sheet with the link; its "Embed" button opens a dialog with a size choice (small, medium, large), the `<iframe>` code to copy and a preview (`/embed/<id>`, no autoplay, no cookies). Images, videos, reels and podcast episodes can be embedded, tweets cannot. Embeds do not count in the [statistics](privacy.md).
- **Embed policy** (admin area, "Sharing and feeds"): _Anywhere_, _Only certain sites_ (list of `https://host` origins, a leading `*.` is allowed) or _Nowhere_. The instance serves it as `frame-ancestors`. All other pages can never be embedded (`X-Frame-Options: DENY`).
- Password-protected and private posts can never be embedded.
- The reverse proxy must not set its own frame headers for `/embed/*`; the shipped Caddyfile does not.
- **oEmbed:** post pages point to `/api/oembed?url=<post address>&format=json`. The response is of type `rich` with the `<iframe>`. With the policy _Nowhere_ and for non-public posts it answers 404.

## Search, tags, collections

- `/search` searches titles, descriptions and tags of public posts. At most 30 requests per minute per IP address.
- Tags appear on the post page and lead to `/tag/<tag>`.
- Collections live under `/c`; public collections have their own feed.
- `/sitemap.xml` and `/robots.txt` come from the instance and are derived from `APP_URL`.
