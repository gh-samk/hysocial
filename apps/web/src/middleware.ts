import { defineMiddleware } from "astro:middleware";
import { frameAncestors } from "../../api/src/share/domain.ts";
import { embedSite } from "./lib/site.ts";

// Das Setup-Token steht in der URL: nie als Referer weitergeben. Seiten enthalten Sitzungsdaten: nicht cachen.
// Frame-Schutz: alles außer /embed/* ist nicht einbettbar; /embed/* folgt der Einbettungsrichtlinie der Instanz.
export const onRequest = defineMiddleware(async (ctx, next) => {
  const res = await next();
  res.headers.set("Referrer-Policy", "no-referrer");
  res.headers.set("X-Content-Type-Options", "nosniff");
  if (/^\/embed(\/|$)/.test(ctx.url.pathname)) {
    const site = await embedSite();
    // API nicht erreichbar: wie "off" (nirgends einbettbar); frameAncestors fällt bei Zweifel ebenfalls auf 'none'.
    res.headers.set(
      "Content-Security-Policy",
      frameAncestors(site?.embedPolicy ?? "off", site?.embedOrigins),
    );
    res.headers.delete("X-Frame-Options");
    res.headers.delete("Set-Cookie"); // die Embed-Seite setzt nie ein Cookie
  } else {
    res.headers.set("X-Frame-Options", "DENY");
    res.headers.set("Content-Security-Policy", "frame-ancestors 'none'");
  }
  if (!res.headers.has("Cache-Control") && res.headers.get("content-type")?.includes("text/html")) {
    res.headers.set("Cache-Control", "no-store");
  }
  return res;
});
