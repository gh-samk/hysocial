import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("astro:middleware", () => ({ defineMiddleware: <T>(f: T) => f }));
const { onRequest } = await import("./middleware.ts");

const run = (path: string, init: ResponseInit = {}) =>
  (onRequest as unknown as (c: unknown, n: () => Promise<Response>) => Promise<Response>)(
    { url: new URL(path, "https://hy.example") },
    async () => new Response("x", { headers: { "content-type": "text/html" }, ...init }),
  );
const site = (embedPolicy: string, embedOrigins: string[] = []) =>
  vi.stubGlobal("fetch", async () =>
    Response.json({ language: "de", title: "T", embedPolicy, embedOrigins }),
  );

afterEach(() => vi.unstubAllGlobals());

describe("Frame-Schutz", () => {
  it.each([
    "/",
    "/p/aaaaaaaaaaaaaaaa",
    "/login",
    "/login/recovery",
    "/admin",
    "/admin/media/x",
    "/setup",
    "/feed.xml",
    "/feed/podcasts.xml",
    "/sitemap.xml",
    "/robots.txt",
    "/images",
    "/embeds",
    "/nicht/da",
    "/500",
  ])("%s: DENY und frame-ancestors 'none'", async (path) => {
    site("any"); // die Richtlinie darf hier nie durchschlagen
    for (const init of [{}, { status: 404 }, { status: 500 }]) {
      const res = await run(path, init);
      expect(res.headers.get("x-frame-options")).toBe("DENY");
      expect(res.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    }
  });

  it("/embed: Richtlinie any, list, off; kein X-Frame-Options, kein Cookie", async () => {
    site("any");
    let res = await run("/embed/aaaaaaaaaaaaaaaa", { headers: { "set-cookie": "a=b" } });
    expect(res.headers.get("content-security-policy")).toBe("frame-ancestors *");
    expect(res.headers.get("x-frame-options")).toBeNull();
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");

    site("list", ["https://a.example", "https://*.b.example"]);
    res = await run("/embed/aaaaaaaaaaaaaaaa", { status: 404 });
    expect(res.headers.get("content-security-policy")).toBe(
      "frame-ancestors https://a.example https://*.b.example",
    );

    site("off");
    res = await run("/embed/aaaaaaaaaaaaaaaa");
    expect(res.headers.get("content-security-policy")).toBe("frame-ancestors 'none'");
  });

  it("/embed: Header-Injection über Ursprünge und nicht erreichbare API enden bei 'none'", async () => {
    site("list", ["https://a.example; script-src *"]);
    expect((await run("/embed/x")).headers.get("content-security-policy")).toBe(
      "frame-ancestors 'none'",
    );
    vi.stubGlobal("fetch", async () => {
      throw new Error("down");
    });
    expect((await run("/embed/x")).headers.get("content-security-policy")).toBe(
      "frame-ancestors 'none'",
    );
  });
});
