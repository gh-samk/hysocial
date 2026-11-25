import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as robots } from "./robots.txt.ts";
import { clearPublicAllCache } from "../lib/server.ts";
import { GET as sitemap } from "./sitemap.xml.ts";

type Ctx = Parameters<typeof sitemap>[0];
const ctx = (host: string) =>
  ({
    url: new URL(`http://${host}/sitemap.xml`),
    request: new Request(`http://${host}/`, { headers: { host } }),
  }) as unknown as Ctx;

afterEach(() => {
  clearPublicAllCache();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Sitemap und robots.txt", () => {
  it("Host-Header ändert keine URL; abgefragt werden nur die öffentlichen Listen", async () => {
    vi.stubEnv("APP_URL", "https://hy.example.org");
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (u: URL) => {
      calls.push(u.pathname + u.search);
      if (u.pathname === "/api/public/collections")
        return Response.json({
          items: [{ publicId: "cccccccccccccccc", title: "T", description: "" }],
        });
      if (u.pathname === "/api/public/note-items")
        return Response.json({
          items: [
            { publicId: "nnnnnnnnnnnnnnnn", body: "Hallo", createdAt: "2026-02-01T00:00:00.000Z" },
          ],
        });
      const first = !u.searchParams.has("cursor");
      return Response.json({
        items: [
          {
            publicId: first ? "aaaaaaaaaaaaaaaa" : "bbbbbbbbbbbbbbbb",
            publishedAt: null,
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        ],
        nextCursor: first ? "c1" : null,
      });
    });
    const res = await sitemap(ctx("evil.example"));
    const body = await res.text();
    expect(calls).toEqual([
      "/api/public/media",
      "/api/public/media?cursor=c1",
      "/api/public/collections",
      "/api/public/note-items",
    ]);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    expect(body).toContain("https://hy.example.org/c/cccccccccccccccc");
    expect(body).toContain("https://hy.example.org/p/aaaaaaaaaaaaaaaa");
    expect(body).toContain("https://hy.example.org/p/bbbbbbbbbbbbbbbb");
    expect(body).toContain("https://hy.example.org/n/nnnnnnnnnnnnnnnn");
    expect(body).not.toContain("evil.example");
    expect(await (await robots(ctx("evil.example"))).text()).not.toContain("evil.example");
  });

  it("zweiter Abruf innerhalb von 60 s fragt die Beitragsliste nicht erneut ab, danach wieder", async () => {
    vi.stubEnv("APP_URL", "https://hy.example.org");
    vi.useFakeTimers({ toFake: ["Date"] });
    let media = 0;
    vi.stubGlobal("fetch", async (u: URL) => {
      if (u.pathname === "/api/public/collections") return Response.json({ items: [] });
      if (u.pathname === "/api/public/note-items") return new Response("{}", { status: 404 }); // Bereich aus
      media++;
      return Response.json({ items: [], nextCursor: null });
    });
    await sitemap(ctx("x"));
    await sitemap(ctx("x"));
    expect(media).toBe(1);
    vi.setSystemTime(Date.now() + 61_000);
    await sitemap(ctx("x"));
    expect(media).toBe(2);
    vi.useRealTimers();
  });

  it("ohne APP_URL oder bei API-Fehler 503 statt falscher Adressen", async () => {
    vi.stubEnv("APP_URL", "");
    expect((await sitemap(ctx("evil.example"))).status).toBe(503);
    expect((await robots(ctx("evil.example"))).status).toBe(503);
    vi.stubEnv("APP_URL", "https://hy.example.org");
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 500 }));
    expect((await sitemap(ctx("x"))).status).toBe(503);
  });

  it("Gedanken: Bereich aus (404) lässt die Sitemap gültig, ohne /n/-Einträge", async () => {
    vi.stubEnv("APP_URL", "https://hy.example.org");
    vi.stubGlobal("fetch", async (u: URL) =>
      u.pathname === "/api/public/note-items"
        ? new Response("{}", { status: 404 })
        : Response.json({ items: [], nextCursor: null }),
    );
    const res = await sitemap(ctx("x"));
    expect(res.status).toBe(200);
    expect(await res.text()).not.toContain("/n/");
  });
});
