import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as instance } from "./feed.xml.ts";
import { GET as slugged } from "./feed/[slug].xml.ts";

type Ctx = Parameters<typeof slugged>[0];
const ctx = (slug: string, headers: Record<string, string> = {}) =>
  ({
    params: { slug },
    request: new Request("http://evil.example/feed", {
      headers: { host: "evil.example", ...headers },
    }),
  }) as unknown as Ctx;

const feed = {
  collection: { title: "Reise", description: "" },
  items: [
    {
      publicId: "aaaaaaaaaaaaaaaa",
      title: "Eins",
      description: null,
      publishedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      durationMs: null,
      season: null,
      episode: null,
      explicit: false,
      enclosure: { variant: "web", mime: "video/mp4", sizeBytes: 10 },
      hasFeedImage: false,
    },
  ],
};
const stubApi = (collectionStatus = 200) => {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (u: URL) => {
    calls.push(u.pathname + u.search);
    if (u.pathname === "/api/public/site")
      return Response.json({
        title: "Hy",
        description: "",
        language: "de",
        author: null,
        category: null,
        explicit: false,
        coverUrl: null,
      });
    return collectionStatus === 200
      ? Response.json(feed)
      : new Response("{}", { status: collectionStatus });
  });
  return calls;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Feed-Endpunkte", () => {
  it("Host-Header ändert keine URL; Header für Cache und Typ", async () => {
    vi.stubEnv("APP_URL", "https://hy.example.org");
    const calls = stubApi();
    const res = await instance(ctx("") as never);
    const body = await res.text();
    expect(res.headers.get("content-type")).toBe("application/rss+xml; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    expect(body).toContain("https://hy.example.org/p/aaaaaaaaaaaaaaaa");
    expect(body).not.toContain("evil.example");
    expect(calls).toContain("/api/public/feed-items");
  });

  it("304 bei If-None-Match (auch W/ und Liste), sonst 200", async () => {
    vi.stubEnv("APP_URL", "https://hy.example.org");
    stubApi();
    const first = await slugged(ctx("videos"));
    const etag = first.headers.get("etag")!;
    expect(etag).toMatch(/^"[\w-]+"$/);
    for (const v of [etag, `W/${etag}`, `"x", ${etag}`]) {
      const res = await slugged(ctx("videos", { "if-none-match": v }));
      expect([res.status, await res.text()]).toEqual([304, ""]);
    }
    expect((await slugged(ctx("videos", { "if-none-match": '"other"' }))).status).toBe(200);
  });

  it("Typ filtert in der API; Sammlung ohne Feed (404 der API) und unbekannter Name 404", async () => {
    vi.stubEnv("APP_URL", "https://hy.example.org");
    const calls = stubApi();
    await slugged(ctx("reels"));
    expect(calls).toContain("/api/public/feed-items?type=reel");
    expect((await slugged(ctx("c-abcdefghijklmnop"))).status).toBe(200);
    expect(calls).toContain("/api/public/feed-items?collection=abcdefghijklmnop");
    for (const slug of ["nope", "c-x", "constructor", "__proto__", "c-ABCDEFGHIJKLMNOP"])
      expect((await slugged(ctx(slug))).status, slug).toBe(404);
    stubApi(404);
    expect((await slugged(ctx("c-abcdefghijklmnop"))).status).toBe(404);
  });

  it("ohne APP_URL oder bei API-Fehler 503", async () => {
    vi.stubEnv("APP_URL", "");
    stubApi();
    expect((await instance(ctx("") as never)).status).toBe(503);
    vi.stubEnv("APP_URL", "https://hy.example.org");
    stubApi(500);
    expect((await slugged(ctx("videos"))).status).toBe(503);
  });

  it("Gedanken-Feed: 200 mit /n/-Links, ohne enclosure; Bereich aus (404 der API) 404", async () => {
    vi.stubEnv("APP_URL", "https://hy.example.org");
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (u: URL) => {
      calls.push(u.pathname);
      if (u.pathname === "/api/public/site")
        return Response.json({ title: "Hy", description: "", language: "de" });
      return Response.json({
        items: [
          { publicId: "nnnnnnnnnnnnnnnn", body: "Hallo", createdAt: "2026-01-01T00:00:00.000Z" },
        ],
      });
    });
    const res = await slugged(ctx("notes"));
    const body = await res.text();
    expect(res.headers.get("content-type")).toBe("application/rss+xml; charset=utf-8");
    expect(body).toContain("https://hy.example.org/n/nnnnnnnnnnnnnnnn");
    expect(body).not.toContain("enclosure");
    expect(calls).toContain("/api/public/note-items");
    expect(calls).not.toContain("/api/public/feed-items");
    vi.stubGlobal("fetch", async (u: URL) =>
      u.pathname === "/api/public/site"
        ? Response.json({ title: "Hy", description: "", language: "de" })
        : new Response("{}", { status: 404 }),
    );
    expect((await slugged(ctx("notes"))).status).toBe(404);
  });
});
