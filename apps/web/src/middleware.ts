import { defineMiddleware } from "astro:middleware";

// Das Setup-Token steht in der URL: nie als Referer weitergeben. Seiten enthalten Sitzungsdaten: nicht cachen.
export const onRequest = defineMiddleware(async (_ctx, next) => {
  const res = await next();
  res.headers.set("Referrer-Policy", "no-referrer");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  if (!res.headers.has("Cache-Control") && res.headers.get("content-type")?.includes("text/html")) {
    res.headers.set("Cache-Control", "no-store");
  }
  return res;
});
