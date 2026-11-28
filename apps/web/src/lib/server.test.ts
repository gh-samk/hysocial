import { afterEach, describe, expect, it, vi } from "vitest";
import {
  adminGet,
  appOrigin,
  countView,
  clearHighlightCache,
  clearTagCache,
  getMe,
  highlights,
  homeRows,
  meOf,
  parseSiteInfo,
  publicDetail,
  publicSearch,
  loadFeed,
  publicStream,
  recentTags,
  siteOrigin,
  siteInfo,
  visitorIp,
  unlockCookieOf,
} from "./server.ts";

const request = new Request("http://localhost/admin");
const reply = (status: number, body: unknown = {}) =>
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("getMe", () => {
  it("5xx ist ein Fehler, keine abgelaufene Sitzung", async () => {
    reply(503);
    expect(await getMe(request)).toBe("error");
  });

  it("Netzfehler ist ein Fehler", async () => {
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("down")));
    expect(await getMe(request)).toBe("error");
  });

  it("401 heißt nicht angemeldet", async () => {
    reply(401);
    expect(await getMe(request)).toBe("none");
  });

  it("200 liefert das Konto", async () => {
    const me = { name: "Sam", email: "sam@example.com", csrf: "x" };
    reply(200, me);
    expect(await getMe(request)).toEqual(me);
  });
});

describe("siteInfo", () => {
  it("Titel und gültige Farbwelt aus /api/public/site, sonst leer (API weg, 5xx, leer, unbekannt)", async () => {
    reply(200, { title: " Mein Kanal ", theme: "kontrast" });
    expect(await siteInfo(new Request("http://x/1"))).toMatchObject({
      title: "Mein Kanal",
      theme: "kontrast",
      notesEnabled: false,
      autoplay: true,
    });
    reply(200, { title: "  ", theme: "neon" });
    expect(await siteInfo(new Request("http://x/2"))).toMatchObject({
      title: undefined,
      theme: undefined,
      notesEnabled: false,
      autoplay: true,
    });
    reply(503);
    expect(await siteInfo(new Request("http://x/3"))).toMatchObject({
      title: undefined,
      theme: undefined,
      notesEnabled: false,
      autoplay: true,
      down: true,
    });
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("down")));
    expect(await siteInfo(new Request("http://x/4"))).toMatchObject({
      title: undefined,
      theme: undefined,
      notesEnabled: false,
      autoplay: true,
      down: true,
    });
  });

  it("Beschreibung, Profilbild als Pfad und Gedanken-Schalter", async () => {
    reply(200, {
      title: "A",
      description: " Hallo ",
      coverUrl: "https://example.org/api/files/x/feed",
      notesEnabled: true,
    });
    expect(await siteInfo(new Request("http://x/6"))).toMatchObject({
      description: "Hallo",
      coverUrl: "/api/files/x/feed",
      notesEnabled: true,
    });
    reply(200, { notesEnabled: "ja", coverUrl: 5 });
    expect(await siteInfo(new Request("http://x/7"))).toMatchObject({
      coverUrl: undefined,
      notesEnabled: false,
      autoplay: true,
    });
  });

  it("Autoplay-Schalter: Standard an, nur ein ausdrückliches false schaltet ab", async () => {
    reply(200, { autoplay: false });
    expect((await siteInfo(new Request("http://x/8"))).autoplay).toBe(false);
    reply(200, { autoplay: "nein" });
    expect((await siteInfo(new Request("http://x/9"))).autoplay).toBe(true);
  });

  it("ruft die API je Anfrage nur einmal ab", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ title: "A" })));
    vi.stubGlobal("fetch", fetchMock);
    const req = new Request("http://x/5");
    await Promise.all([siteInfo(req), siteInfo(req)]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("adminGet", () => {
  it("liefert Daten nur bei 2xx, den Status immer", async () => {
    reply(200, { a: 1 });
    expect(await adminGet(request, "/api/media")).toEqual({ status: 200, data: { a: 1 } });
    reply(404);
    expect(await adminGet(request, "/api/media/x")).toEqual({ status: 404, data: null });
  });

  it("Netzfehler ergibt Status 0", async () => {
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("down")));
    expect(await adminGet(request, "/api/media")).toEqual({ status: 0, data: null });
  });
});

describe("appOrigin", () => {
  it("nutzt ohne gültige APP_URL den eigenen Ursprung", () => {
    vi.stubEnv("APP_URL", "");
    expect(appOrigin(new URL("http://localhost:4321/admin"))).toBe("http://localhost:4321");
    vi.stubEnv("APP_URL", "https://hy.example.org/x");
    expect(appOrigin(new URL("http://localhost:4321/admin"))).toBe("https://hy.example.org");
  });
});

describe("unlockCookieOf", () => {
  const pid = "abcdefghijklmnop";
  it("reicht nur das Freigabe-Cookie dieses Beitrags weiter, nie die Sitzung", () => {
    const header = `session=geheim; __Host-unlock-${pid}=tok; __Host-unlock-zzzzzzzzzzzzzzzz=fremd; theme=dark`;
    expect(unlockCookieOf(header, pid)).toBe(`__Host-unlock-${pid}=tok`);
    expect(unlockCookieOf(`unlock-${pid}=tok`, pid)).toBe(`unlock-${pid}=tok`);
    expect(unlockCookieOf("session=geheim", pid)).toBeUndefined();
    expect(unlockCookieOf(null, pid)).toBeUndefined();
  });
});

describe("publicDetail und siteOrigin", () => {
  it("Passwort-Beitrag ohne Cookie: 404 ohne Daten, Cookie geht an die API", async () => {
    let sent: Headers | undefined;
    vi.stubGlobal("fetch", async (_u: URL, init: RequestInit) => {
      sent = new Headers(init.headers);
      return new Response("{}", { status: 404 });
    });
    const req = new Request("http://x/p/abcdefghijklmnop", {
      headers: { cookie: "session=s; unlock-abcdefghijklmnop=t" },
    });
    expect(await publicDetail(req, "abcdefghijklmnop")).toEqual({ status: 404, data: null });
    expect(sent?.get("cookie")).toBe("unlock-abcdefghijklmnop=t");
  });
  it("siteOrigin kommt nur aus APP_URL", () => {
    vi.stubEnv("APP_URL", "https://hy.example.org/pfad");
    expect(siteOrigin()).toBe("https://hy.example.org");
    vi.stubEnv("APP_URL", "");
    expect(siteOrigin()).toBeNull();
  });
});

describe("Suche", () => {
  it("reicht die Besucher-Adresse (letzter X-Forwarded-For-Eintrag) und q kodiert an die API", async () => {
    let seen: { url: string; ip: string | null } | null = null;
    vi.stubGlobal("fetch", async (u: URL, init: RequestInit) => {
      seen = { url: u.pathname + u.search, ip: new Headers(init.headers).get("x-forwarded-for") };
      return new Response("{}", { status: 429 });
    });
    const req = new Request("http://x/search", {
      headers: { "x-forwarded-for": "1.1.1.1, 9.9.9.9" },
    });
    const res = await publicSearch(req, '"><b>');
    expect(res).toEqual({ status: 429, data: null });
    expect(seen).toEqual({ url: "/api/public/search?q=%22%3E%3Cb%3E", ip: "9.9.9.9" });
    expect(visitorIp(new Request("http://x/"))).toEqual({});
  });
});

describe("countView", () => {
  const spy = () => {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(null, { status: 204 });
    });
    return calls;
  };
  const visit = (headers: Record<string, string>, method = "GET") =>
    new Request("http://localhost/p/x", { method, headers });

  it("meldet POST mit internem Token, Ursprung, User-Agent und Cookie", () => {
    vi.stubEnv("APP_URL", "https://hy.example.org");
    vi.stubEnv("SESSION_SECRET", "geheim-geheim-geheim");
    const calls = spy();
    countView(visit({ "user-agent": "Mozilla/5.0", cookie: "session=abc" }), "abcdefghijklmnop");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toMatch(/\/api\/internal\/hit\/abcdefghijklmnop$/);
    const h = calls[0]!.init.headers as Record<string, string>;
    expect(calls[0]!.init.method).toBe("POST");
    expect(h.origin).toBe("https://hy.example.org");
    expect(h["x-internal"]).toMatch(/^[0-9a-f]{64}$/);
    expect(h["user-agent"]).toBe("Mozilla/5.0");
    expect(h.cookie).toBe("session=abc");
  });

  it("leitet x-forwarded-for für den flüchtigen Besucherschlüssel weiter; Tweets gehen an hit-note", () => {
    vi.stubEnv("APP_URL", "https://hy.example.org");
    vi.stubEnv("SESSION_SECRET", "geheim-geheim-geheim");
    const calls = spy();
    const req = visit({ "user-agent": "Mozilla/5.0", "x-forwarded-for": "203.0.113.5" });
    countView(req, "abcdefghijklmnop");
    countView(req, "abcdefghijklmnop", "note");
    expect(calls[0]!.url).toMatch(/\/api\/internal\/hit\/abcdefghijklmnop$/);
    expect(calls[1]!.url).toMatch(/\/api\/internal\/hit-note\/abcdefghijklmnop$/);
    for (const c of calls)
      expect((c.init.headers as Record<string, string>)["x-forwarded-for"]).toBe("203.0.113.5");
  });

  it("ohne User-Agent, ohne APP_URL/SESSION_SECRET oder bei HEAD: kein Aufruf", () => {
    const calls = spy();
    vi.stubEnv("APP_URL", "https://hy.example.org");
    vi.stubEnv("SESSION_SECRET", "geheim-geheim-geheim");
    countView(visit({}), "x");
    countView(visit({ "user-agent": "Mozilla" }, "HEAD"), "x");
    vi.stubEnv("SESSION_SECRET", "");
    countView(visit({ "user-agent": "Mozilla" }), "x");
    vi.stubEnv("SESSION_SECRET", "geheim-geheim-geheim");
    vi.stubEnv("APP_URL", "");
    countView(visit({ "user-agent": "Mozilla" }), "x");
    expect(calls).toHaveLength(0);
  });

  it("schluckt Netzfehler", async () => {
    vi.stubEnv("APP_URL", "https://hy.example.org");
    vi.stubEnv("SESSION_SECRET", "geheim-geheim-geheim");
    vi.stubGlobal("fetch", () => Promise.reject(new Error("down")));
    expect(() => countView(visit({ "user-agent": "Mozilla" }), "x")).not.toThrow();
    await new Promise((r) => setTimeout(r));
  });
});

describe("publicStream", () => {
  const record = (calls: string[]) =>
    vi.stubGlobal("fetch", async (u: URL) => {
      calls.push(u.search);
      return Response.json({ items: [{ publicId: "p1" }], nextCursor: null });
    });

  it("ohne Startbeitrag genau ein Abruf ohne around", async () => {
    const calls: string[] = [];
    record(calls);
    await publicStream("all", null, null);
    expect(calls).toEqual([""]);
  });

  it("mit Startbeitrag genau ein Abruf mit around (keine Schleife); mit Cursor ohne around", async () => {
    const calls: string[] = [];
    record(calls);
    await publicStream("video", null, "p2");
    await publicStream("video", "c1", "p2");
    expect(calls).toEqual(["?types=video&around=p2", "?types=video&cursor=c1"]);
  });

  it("Fehler der API bleibt ein Fehler", async () => {
    reply(503);
    expect((await publicStream("all", null, "p1")).data).toBeNull();
  });
});

describe("loadFeed", () => {
  const page = (qs: string) => ({
    url: new URL(`http://x/feed${qs}`),
    response: { status: 200, headers: new Headers() },
  });

  it("ok: 200, ?start= ist noindex, normaler Aufruf nicht", async () => {
    reply(200, { items: [], nextCursor: null });
    const a = page("");
    await loadFeed(a, "all");
    expect(a.response.status).toBe(200);
    expect(a.response.headers.get("x-robots-tag")).toBeNull();
    const b = page("?start=abc");
    expect((await loadFeed(b, "all")).start).toBe("abc");
    expect(b.response.headers.get("x-robots-tag")).toBe("noindex");
  });

  it("ungültiger Cursor 400, API-Ausfall 503, beide noindex", async () => {
    reply(400);
    const a = page("?cursor=zzz");
    await loadFeed(a, "all");
    expect(a.response.status).toBe(400);
    expect(a.response.headers.get("x-robots-tag")).toBe("noindex");
    reply(503);
    const b = page("");
    await loadFeed(b, "all");
    expect(b.response.status).toBe(503);
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("down")));
    const c = page("");
    await loadFeed(c, "all");
    expect(c.response.status).toBe(503);
  });
});

describe("Profil und Inhaltsarten aus /api/public/site", () => {
  it("Avatar als Pfad, Bio, höchstens fünf gültige Links; Arten ohne Angabe sind an, Tweets nur bei notesEnabled", () => {
    const s = parseSiteInfo({
      avatarUrl: "https://example.org/api/public/avatar?v=a",
      bio: " Hallo ",
      language: "en",
      links: [
        { url: "https://a.example", label: "A", kind: "web" },
        { url: "javascript:alert(1)", label: "x", kind: "web" },
        { url: "mailto:me@a.example", label: null, kind: "mail" },
        { url: "https://c.example", label: "C", kind: "web" },
        { url: "tel:+491701234567", label: null, kind: "phone" },
        { url: "https://d.example", label: null, kind: "web" },
        { url: "https://e.example", label: null, kind: "web" },
      ],
      imagesEnabled: false,
      notesEnabled: true,
    });
    expect(s.avatarUrl).toBe("/api/public/avatar?v=a");
    expect(s.bio).toBe("Hallo");
    expect(s.language).toBe("en");
    expect(s.links).toEqual([
      { url: "https://a.example", label: "A", kind: "web" },
      { url: "mailto:me@a.example", label: null, kind: "mail" },
      { url: "https://c.example", label: "C", kind: "web" },
      { url: "tel:+491701234567", label: null, kind: "phone" },
      { url: "https://d.example", label: null, kind: "web" },
    ]);
    expect(s.types).toEqual({ image: false, reel: true, video: true, podcast: true, note: true });
    expect(parseSiteInfo(null).types).toMatchObject({ image: true, note: false });
  });
});

describe("meOf", () => {
  it("ohne Sitzungs-Cookie nicht angemeldet, ohne API-Aufruf", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await meOf(new Request("http://x/a"))).toBe("none");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("Startseite: Reihen, Tags, Sammlungs-Cover", () => {
  it("homeRows: je eingeschalteter Medienart ein Abruf (Tweets nie), höchstens vier Einträge, Fehler gemeldet", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (u: URL) => {
      calls.push(u.search);
      if (u.search.includes("types=reel")) return new Response("{}", { status: 503 });
      const items = Array.from({ length: 6 }, (_, i) => ({
        kind: "note",
        publicId: `n${i}`,
        body: "x",
        createdAt: "2026-01-01T00:00:00Z",
      }));
      return Response.json({ items, nextCursor: null });
    });
    const r = await homeRows({ image: true, reel: true, video: false, podcast: false, note: true });
    expect(calls.sort()).toEqual(["?types=image", "?types=reel"]);
    expect(r.rows.image).toHaveLength(4);
    expect(r.rows.reel).toBeUndefined();
    expect(r.failed).toBe(true);
  });

  it("recentTags: häufigste Tags der neuesten Beiträge, kurz gemerkt", async () => {
    clearTagCache();
    const fetchMock = vi.fn(async () =>
      Response.json({
        items: [
          { kind: "media", tags: ["a", "b"] },
          { kind: "media", tags: ["b"] },
          { kind: "note", publicId: "n", body: "x", createdAt: "" },
        ],
        nextCursor: null,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await recentTags()).toEqual(["b", "a"]);
    expect(await recentTags()).toEqual(["b", "a"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    clearTagCache();
  });

  it("highlights: Cover aus dem ersten Bild der Sammlung, ohne Treffer null", async () => {
    clearHighlightCache();
    vi.stubGlobal("fetch", async (u: URL) =>
      u.pathname.endsWith("/collections")
        ? Response.json({
            items: [
              { publicId: "c1", title: "A", description: "" },
              { publicId: "c2", title: "B", description: "" },
            ],
          })
        : Response.json({
            publicId: "x",
            items: u.pathname.endsWith("c1")
              ? [
                  { type: "video", previewUrl: "https://e.org/api/files/v/thumb" },
                  { type: "image", previewUrl: "https://e.org/api/files/i/thumb" },
                ]
              : [],
          }),
    );
    expect((await highlights()).map((h) => h.cover)).toEqual(["/api/files/i/thumb", null]);
    clearHighlightCache();
  });
});
