import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import {
  instanceProfile,
  media,
  mediaFile,
  note,
  noteStatDaily,
  owner,
  statDaily,
} from "@hysocial/db";
import { localStorage, storageKey, type Storage } from "@hysocial/storage";
import { createApp } from "./app.ts";
import { createStats } from "./stats.ts";
import { createVisitorDedup } from "./visitors.ts";
import { publicId } from "./media/domain.ts";
import { signUnlock } from "./media/signing.ts";
import { internalToken } from "./stats.ts";
import { createOwner, env, ORIGIN, setup } from "./test-helpers.ts";

const BROWSER =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15";
const TEST_IP = "198.51.100.77";
const BODY = "0123456789";
const HEADERS = { "x-internal": internalToken(env) };
// Wie hinter Caddy: privater Peer, die Besucher-IP steht in X-Forwarded-For.
const PROXY = { incoming: { socket: { remoteAddress: "10.0.0.2" } } };

async function fixture(wrap: (s: Storage) => Storage = (s) => s) {
  const t = setup();
  const o = await createOwner(t);
  const ownerId = t.db.select().from(owner).get()!.id;
  const storage = localStorage(mkdtempSync(join(tmpdir(), "hy-stats-")));
  const app = createApp(env, t.db, { storage: wrap(storage) });
  const add = async (over: Partial<typeof media.$inferInsert> = {}) => {
    const id = crypto.randomUUID();
    const pid = publicId();
    const now = new Date();
    t.db
      .insert(media)
      .values({
        id,
        ownerId,
        publicId: pid,
        type: "video",
        title: "Mein Beitrag",
        visibility: "public",
        status: "ready",
        createdAt: now,
        updatedAt: now,
        ...over,
      })
      .run();
    for (const variant of ["web", "original"] as const) {
      const key = storageKey(id, variant, "mp4");
      await storage.put(key, Readable.from([BODY]), BODY.length);
      t.db
        .insert(mediaFile)
        .values({
          id: crypto.randomUUID(),
          ownerId,
          mediaId: id,
          variant,
          storageKey: key,
          mime: "video/mp4",
          sizeBytes: BODY.length,
        })
        .run();
    }
    return { id, pid };
  };
  const hit = (
    pid: string,
    init: { ua?: string | null; cookie?: string; headers?: object; ip?: string } = {},
  ) =>
    app.request(
      `/api/internal/hit/${pid}`,
      {
        method: "POST",
        headers: {
          origin: ORIGIN,
          ...(init.headers ?? HEADERS),
          ...(init.ua === null ? {} : { "user-agent": init.ua ?? BROWSER }),
          ...(init.cookie ? { cookie: init.cookie } : {}),
          "x-forwarded-for": init.ip ?? TEST_IP,
        },
      },
      PROXY,
    );
  const file = (pid: string, query = "", init: RequestInit = {}, cookie?: string) =>
    app.request(`/api/files/${pid}/web${query}`, {
      ...init,
      headers: { ...(cookie ? { cookie } : {}), "user-agent": BROWSER, ...init.headers },
    });
  const rows = () => t.db.select().from(statDaily).all();
  const total = (kind: "views" | "plays", id?: string) =>
    rows()
      .filter((r) => !id || r.mediaId === id)
      .reduce((n, r) => n + r[kind], 0);
  return { ...t, app, cookie: o.cookie, csrf: o.csrf, ownerId, add, hit, file, rows, total };
}

describe("POST /api/internal/hit/:publicId", () => {
  it("ohne oder mit falschem Header: 404, nichts gezählt", async () => {
    const f = await fixture();
    const { pid } = await f.add();
    for (const headers of [
      {},
      { "x-internal": "falsch" },
      { "x-internal": HEADERS["x-internal"] + "0" },
    ])
      expect((await f.hit(pid, { headers })).status).toBe(404);
    expect(f.rows()).toEqual([]);
  });

  it("zweimal aufgerufen: views=2, Antwort 204 ohne Inhalt", async () => {
    const f = await fixture();
    const { id, pid } = await f.add();
    for (let i = 0; i < 2; i++) {
      const res = await f.hit(pid, { ip: `198.51.100.${i}` }); // verschiedene Besucher
      expect(res.status).toBe(204);
      expect(await res.text()).toBe("");
    }
    expect(f.rows()).toEqual([
      { mediaId: id, day: new Date().toISOString().slice(0, 10), views: 2, plays: 0 },
    ]);
  });

  it("zählt unlisted, nicht private, unfertig oder Passwort ohne Freigabe; unbekannte ID antwortet gleich", async () => {
    const f = await fixture();
    const unlisted = await f.add({ visibility: "unlisted" });
    const priv = await f.add({ visibility: "private" });
    const processing = await f.add({ status: "processing" });
    const pw = await f.add({ visibility: "password", passwordHash: "hash-hash" });
    for (const m of [unlisted, priv, processing, pw, { id: "", pid: "gibtesnicht1234" }])
      expect((await f.hit(m.pid)).status).toBe(204);
    expect(f.rows().map((r) => r.mediaId)).toEqual([unlisted.id]);
  });

  it("Passwort-Beitrag mit gültiger Freigabe zählt, mit fremdem Cookie nicht", async () => {
    const f = await fixture();
    const { id, pid } = await f.add({ visibility: "password", passwordHash: "hash-hash" });
    const name = `__Host-unlock-${pid}`;
    await f.hit(pid, { cookie: `${name}=${signUnlock(env, pid, "anderer-hash", Date.now())}` });
    expect(f.total("views", id)).toBe(0);
    await f.hit(pid, { cookie: `${name}=${signUnlock(env, pid, "hash-hash", Date.now())}` });
    expect(f.total("views", id)).toBe(1);
  });

  it("Bot-User-Agents, leerer und fehlender User-Agent zählen nicht", async () => {
    const f = await fixture();
    const { pid } = await f.add();
    for (const ua of ["curl/8.4.0", "Googlebot/2.1", "", null]) await f.hit(pid, { ua });
    expect(f.rows()).toEqual([]);
  });

  it("der Besitzer (gültige Session) zählt nicht", async () => {
    const f = await fixture();
    const { pid } = await f.add();
    await f.hit(pid, { cookie: f.cookie });
    expect(f.rows()).toEqual([]);
  });

  it("stats_enabled=false: keine Zählung; vorhandene Zahlen bleiben", async () => {
    const f = await fixture();
    const { id, pid } = await f.add();
    await f.hit(pid);
    f.db
      .insert(instanceProfile)
      .values({ id: 1, ownerId: f.ownerId, title: "T", statsEnabled: false, updatedAt: new Date() })
      .run();
    await f.hit(pid);
    expect(f.total("views", id)).toBe(1);
  });

  it("Deckel: höchstens 60 Zähler je Medium und Minute", async () => {
    const f = await fixture();
    const { id, pid } = await f.add();
    const other = await f.add();
    for (let i = 0; i < 65; i++) await f.hit(pid, { ip: `198.51.100.${i}` });
    await f.hit(other.pid);
    expect(f.total("views", id)).toBe(60);
    expect(f.total("views", other.id)).toBe(1);
  });

  it("Medium löschen entfernt seine Zähler", async () => {
    const f = await fixture();
    const { id, pid } = await f.add();
    await f.hit(pid);
    f.db.delete(media).run();
    expect(f.total("views", id)).toBe(0);
    expect(f.rows()).toEqual([]);
  });
});

describe("Datenschutz: nichts Personenbezogenes in der Datenbank", () => {
  it("der Dump enthält weder Test-IP noch User-Agent noch Token", async () => {
    const f = await fixture();
    const { pid } = await f.add();
    await f.hit(pid, { ua: BROWSER });
    await f.file(pid, "", { headers: { "x-forwarded-for": TEST_IP } });
    expect(f.rows()).toHaveLength(1);
    const dump = f.db.$client.serialize().toString("latin1");
    for (const secret of [TEST_IP, "Macintosh", "AppleWebKit", HEADERS["x-internal"]])
      expect(dump, secret).not.toContain(secret);
  });
});

describe("Wiedergaben (Datei-Route)", () => {
  it("komplett laden zählt plays einmal; Range ab Byte 0 zählt, ab 1000 oder Suffix nicht", async () => {
    const f = await fixture();
    const { id, pid } = await f.add();
    expect((await f.file(pid)).status).toBe(200);
    expect(f.total("plays", id)).toBe(1);
    // Derselbe Besucher zählt in 30 Minuten nur einmal; ein anderer User-Agent ist ein anderer Besucher.
    const other = { "user-agent": BROWSER + " Zweitgeraet" };
    expect((await f.file(pid, "", { headers: { range: "bytes=0-", ...other } })).status).toBe(206);
    expect(f.total("plays", id)).toBe(2);
    expect((await f.file(pid, "", { headers: { range: "bytes=5-" } })).status).toBe(206);
    expect((await f.file(pid, "", { headers: { range: "bytes=-3" } })).status).toBe(206);
    expect((await f.file(pid, "", { headers: { range: "bytes=1000-" } })).status).toBe(416);
    expect(f.total("plays", id)).toBe(2);
    expect(f.total("views", id)).toBe(0);
  });

  it("S3-Weiterleitung (302) zählt wie die lokale Auslieferung; Embed, HEAD und Besitzer nicht", async () => {
    const f = await fixture((s) => ({ ...s, presignGet: async (k) => `https://s3.test/${k}` }));
    const { id, pid } = await f.add();
    expect((await f.file(pid)).status).toBe(302);
    expect(f.total("plays", id)).toBe(1);
    expect((await f.file(pid, "", { headers: { range: "bytes=5-" } })).status).toBe(302);
    expect((await f.file(pid, "?e=1")).status).toBe(302);
    expect((await f.file(pid, "", { method: "HEAD" })).status).toBe(302);
    expect((await f.file(pid, "", {}, f.cookie)).status).toBe(302);
    expect(f.total("plays", id)).toBe(1);
  });

  it("Bots, curl und leerer User-Agent zählen keine Wiedergabe (lokal und S3)", async () => {
    for (const over of [
      undefined,
      (s: Storage): Storage => ({ ...s, presignGet: async (k) => `https://s3.test/${k}` }),
    ]) {
      const f = await fixture(over);
      const { id, pid } = await f.add();
      for (const ua of ["curl/8.4", "Googlebot/2.1", ""])
        await f.file(pid, "", { headers: { "user-agent": ua } });
      expect(f.total("plays", id)).toBe(0);
      await f.file(pid);
      expect(f.total("plays", id)).toBe(1);
    }
  });

  it("Embed-URL (?e=1), HEAD, andere Varianten und der Besitzer zählen nicht", async () => {
    const f = await fixture();
    const { id, pid } = await f.add();
    expect((await f.file(pid, "?e=1")).status).toBe(200);
    expect((await f.file(pid, "", { method: "HEAD" })).status).toBe(200);
    expect((await f.file(pid, "", {}, f.cookie)).status).toBe(200);
    expect(
      (await f.app.request(`/api/files/${pid}/original`, { headers: { cookie: f.cookie } })).status,
    ).toBe(200);
    expect(f.total("plays", id)).toBe(0);
  });

  it("private/unfertig/Passwort ohne Signatur: 404 und keine Zeile", async () => {
    const f = await fixture();
    for (const over of [
      { visibility: "private" as const },
      { status: "processing" as const },
      { visibility: "password" as const },
    ]) {
      const { pid } = await f.add(over);
      expect((await f.file(pid)).status).toBe(404);
    }
    expect(f.rows()).toEqual([]);
  });

  it("stats_enabled=false zählt keine Wiedergaben", async () => {
    const f = await fixture();
    const { pid } = await f.add();
    f.db
      .insert(instanceProfile)
      .values({ id: 1, ownerId: f.ownerId, title: "T", statsEnabled: false, updatedAt: new Date() })
      .run();
    await f.file(pid);
    expect(f.rows()).toEqual([]);
  });
});

describe("GET /api/stats", () => {
  const today = () => new Date().toISOString().slice(0, 10);

  it("ohne Session 401", async () => {
    const f = await fixture();
    expect((await f.app.request("/api/stats")).status).toBe(401);
  });

  it("Instanz: Summe, Reihe der letzten Tage, Top 5; Medium: nur eigene Zähler", async () => {
    const f = await fixture();
    const ms = [];
    for (let i = 0; i < 6; i++) ms.push(await f.add({ title: `M${i}` }));
    ms.forEach((m, i) =>
      f.db
        .insert(statDaily)
        .values([
          { mediaId: m.id, day: today(), views: i + 1, plays: 1 },
          { mediaId: m.id, day: "2020-01-01", views: 100, plays: 100 }, // außerhalb des Zeitraums
        ])
        .run(),
    );
    const get = async (q = "") => {
      const res = await f.app.request(`/api/stats${q}`, { headers: { cookie: f.cookie } });
      expect(res.status).toBe(200);
      return (await res.json()) as {
        enabled: boolean;
        total: { views: number; plays: number };
        series: { day: string; views: number; plays: number }[];
        top: { title: string; views: number }[];
      };
    };
    const all = await get();
    expect(all.enabled).toBe(true);
    expect(all.total).toEqual({ views: 21 + 600, plays: 6 + 600 });
    expect(all.series).toEqual([{ day: today(), views: 21, plays: 6 }]);
    expect(all.top.map((t) => [t.title, t.views])).toEqual([
      ["M5", 6],
      ["M4", 5],
      ["M3", 4],
      ["M2", 3],
      ["M1", 2],
    ]);
    const one = await get(`?mediaId=${ms[2]!.id}`);
    expect(one.series).toEqual([{ day: today(), views: 3, plays: 1 }]);
    expect(one.top).toEqual([]);
    expect((await get("?days=365")).series).toHaveLength(1);
  });

  it("fremde oder unbekannte Medien-ID: 404; ungültige Parameter: 400", async () => {
    const f = await fixture();
    f.db
      .insert(owner)
      .values({ id: "o2", name: "X", email: "x@example.com", createdAt: new Date() })
      .run();
    const foreign = crypto.randomUUID();
    f.db
      .insert(media)
      .values({
        id: foreign,
        ownerId: "o2",
        publicId: publicId(),
        type: "image",
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run();
    const get = (q: string) => f.app.request(`/api/stats${q}`, { headers: { cookie: f.cookie } });
    expect((await get(`?mediaId=${foreign}`)).status).toBe(404);
    expect((await get(`?mediaId=${crypto.randomUUID()}`)).status).toBe(404);
    for (const q of ["?mediaId=kaputt", "?days=0", "?days=366", "?days=abc"])
      expect((await get(q)).status, q).toBe(400);
  });
});

describe("Quelltext", () => {
  it("web/pages/embed ruft keinen Zähler auf", () => {
    const page = readFileSync(
      new URL("../../web/src/pages/embed/[id].astro", import.meta.url),
      "utf8",
    );
    expect(page).not.toMatch(/countView|internal\/hit/);
  });
});

describe("Eindeutige Besuche (30 Minuten, flüchtiger Schlüssel)", () => {
  const t0 = new Date("2026-03-01T10:00:00Z");
  const min = (m: number) => new Date(t0.getTime() + m * 60_000);
  const me = { ip: "198.51.100.1", ua: BROWSER };

  it("derselbe Besucher zählt je Beitrag und Art einmal, nach 30 Minuten wieder", () => {
    const repeat = createVisitorDedup();
    expect(repeat("views", "a", me, t0)).toBe(false);
    expect(repeat("views", "a", me, min(0.05))).toBe(true); // Neuladen nach Sekunden
    expect(repeat("views", "a", me, min(29))).toBe(true);
    expect(repeat("views", "a", me, min(31))).toBe(false); // Fenster abgelaufen: zählt wieder
    expect(repeat("views", "a", me, min(32))).toBe(true);
  });

  it("anderer User-Agent, andere IP, anderer Beitrag und andere Art zählen eigen", () => {
    const repeat = createVisitorDedup();
    expect(repeat("views", "a", me, t0)).toBe(false);
    expect(repeat("views", "a", { ...me, ua: BROWSER + " Firefox" }, t0)).toBe(false);
    expect(repeat("views", "a", { ...me, ip: "198.51.100.2" }, t0)).toBe(false);
    expect(repeat("views", "b", me, t0)).toBe(false);
    expect(repeat("plays", "a", me, t0)).toBe(false);
    expect(repeat("views", "a", me, t0)).toBe(true);
  });

  it("Tageswechsel (UTC) verwirft die Schlüssel, die Map bleibt unter der Obergrenze", () => {
    const repeat = createVisitorDedup();
    expect(repeat("views", "a", me, new Date("2026-03-01T23:59:00Z"))).toBe(false);
    expect(repeat("views", "a", me, new Date("2026-03-02T00:01:00Z"))).toBe(false); // neues Salz
    for (let i = 0; i < 100_050; i++) repeat("views", "x", { ip: String(i), ua: "u" }, t0);
    expect(repeat("views", "x", { ip: "100049", ua: "u" }, t0)).toBe(true); // neuester bleibt
    expect(repeat("views", "x", { ip: "0", ua: "u" }, t0)).toBe(false); // ältester wurde verdrängt
  });

  it("Stats.count: gleicher Besucher einmal, Besitzer nie; ohne Besucher keine Zusammenfassung", async () => {
    const f = await fixture();
    const { id } = await f.add();
    const m = f.db.select().from(media).get()!;
    const stats = createStats(f.db);
    const input = { media: m, viewer: null, unlocked: false, embed: false };
    expect(stats.count("views", input, t0, me)).toBe(true);
    expect(stats.count("views", input, min(1), me)).toBe(false);
    expect(stats.count("views", input, min(31), me)).toBe(true);
    expect(stats.count("views", input, min(31), { ...me, ua: "Andere" })).toBe(true);
    expect(stats.count("views", { ...input, viewer: { ownerId: f.ownerId } }, min(60), me)).toBe(
      false,
    );
    expect(f.total("views", id)).toBe(3);
  });

  it("Route: Neuladen nach Sekunden zählt einmal, anderer Browser extra, Bots und Besitzer nie", async () => {
    const f = await fixture();
    const { id, pid } = await f.add();
    await f.hit(pid);
    await f.hit(pid); // Neuladen
    expect(f.total("views", id)).toBe(1);
    await f.hit(pid, { ua: BROWSER + " Firefox" });
    expect(f.total("views", id)).toBe(2);
    await f.hit(pid, { ua: "Googlebot/2.1", ip: "198.51.100.9" });
    await f.hit(pid, { ua: "curl/8.0", ip: "198.51.100.8" });
    await f.hit(pid, { ua: null, ip: "198.51.100.7" });
    await f.hit(pid, { cookie: f.cookie, ip: "198.51.100.6" }); // Besitzer
    expect(f.total("views", id)).toBe(2);
  });

  it("Wiedergaben: dieselbe Datei erneut geladen zählt einmal", async () => {
    const f = await fixture();
    const { id, pid } = await f.add();
    await f.file(pid);
    await f.file(pid, "", { headers: { range: "bytes=0-" } });
    expect(f.total("plays", id)).toBe(1);
  });
});

async function addNote(
  f: Awaited<ReturnType<typeof fixture>>,
  over: Partial<typeof note.$inferInsert> = {},
) {
  const id = crypto.randomUUID();
  const pid = publicId();
  f.db
    .insert(note)
    .values({
      id,
      ownerId: f.ownerId,
      publicId: pid,
      body: "Ein Gedanke",
      visibility: "public",
      createdAt: new Date(),
      updatedAt: new Date(),
      ...over,
    })
    .run();
  return { id, pid };
}

describe("Aufrufe von Tweets", () => {
  async function notesFixture(notesEnabled = true) {
    const f = await fixture();
    f.db
      .insert(instanceProfile)
      .values({ id: 1, ownerId: f.ownerId, title: "T", notesEnabled, updatedAt: new Date() })
      .run();
    const hitNote = (
      pid: string,
      init: { ua?: string | null; cookie?: string; headers?: object; ip?: string } = {},
    ) =>
      f.app.request(
        `/api/internal/hit-note/${pid}`,
        {
          method: "POST",
          headers: {
            origin: ORIGIN,
            ...(init.headers ?? HEADERS),
            ...(init.ua === null ? {} : { "user-agent": init.ua ?? BROWSER }),
            ...(init.cookie ? { cookie: init.cookie } : {}),
            "x-forwarded-for": init.ip ?? TEST_IP,
          },
        },
        PROXY,
      );
    const views = (id: string) =>
      f.db
        .select()
        .from(noteStatDaily)
        .all()
        .filter((r) => r.noteId === id)
        .reduce((n, r) => n + r.views, 0);
    return { ...f, hitNote, views };
  }

  it("nichts Personenbezogenes in der Datenbank", async () => {
    const f = await notesFixture();
    const { pid } = await f.add();
    const n = await addNote(f);
    await f.hit(pid, { ip: "203.0.113.99" });
    await f.hitNote(n.pid, { ip: "203.0.113.98" });
    const dump = f.db.$client.serialize().toString("latin1");
    for (const secret of ["203.0.113.99", "203.0.113.98", "Macintosh"])
      expect(dump).not.toContain(secret);
  });

  it("falscher Header 404; public und unlisted zählen einmal je Besucher, private nie", async () => {
    const f = await notesFixture();
    const pub = await addNote(f);
    const unl = await addNote(f, { visibility: "unlisted" });
    const priv = await addNote(f, { visibility: "private" });
    expect((await f.hitNote(pub.pid, { headers: {} })).status).toBe(404);
    for (const n of [pub, unl, priv]) {
      expect((await f.hitNote(n.pid)).status).toBe(204);
      await f.hitNote(n.pid); // Neuladen
    }
    expect([f.views(pub.id), f.views(unl.id), f.views(priv.id)]).toEqual([1, 1, 0]);
    await f.hitNote(pub.pid, { ip: "198.51.100.50" });
    expect(f.views(pub.id)).toBe(2);
  });

  it("Bots, Besitzer, ausgeschalteter Bereich, ausgeschaltete Statistik und unbekannte Adresse zählen nicht", async () => {
    const f = await notesFixture();
    const n = await addNote(f);
    await f.hitNote(n.pid, { ua: "Googlebot/2.1", ip: "198.51.100.1" });
    await f.hitNote(n.pid, { ua: null, ip: "198.51.100.2" });
    await f.hitNote(n.pid, { cookie: f.cookie, ip: "198.51.100.3" });
    expect((await f.hitNote("unbekannt00000000")).status).toBe(204);
    expect(f.views(n.id)).toBe(0);
    f.db.update(instanceProfile).set({ statsEnabled: false }).run();
    await f.hitNote(n.pid, { ip: "198.51.100.4" });
    f.db.update(instanceProfile).set({ statsEnabled: true, notesEnabled: false }).run();
    await f.hitNote(n.pid, { ip: "198.51.100.5" });
    expect(f.views(n.id)).toBe(0);
  });

  it("Tweet löschen entfernt die Zähler; die Aufbewahrung (730 Tage) räumt auf", async () => {
    const f = await notesFixture();
    const n = await addNote(f);
    await f.hitNote(n.pid);
    f.db.insert(noteStatDaily).values({ noteId: n.id, day: "2020-01-01", views: 5 }).run();
    const { purgeStats } = await import("@hysocial/db");
    expect(purgeStats(f.db)).toBe(1);
    expect(f.db.select().from(noteStatDaily).all()).toHaveLength(1);
    f.db.delete(note).run();
    expect(f.db.select().from(noteStatDaily).all()).toEqual([]);
  });

  it("GET /api/stats: type-Filter, byType, Tweets in Alle und in der Rangliste", async () => {
    const f = await notesFixture();
    const day = new Date().toISOString().slice(0, 10);
    const img = await f.add({ type: "image", title: "Bild" });
    const reel = await f.add({ type: "reel", title: "Reel" });
    const n = await addNote(f, { body: "Mein Tweet" });
    f.db
      .insert(statDaily)
      .values([
        { mediaId: img.id, day, views: 4, plays: 0 },
        { mediaId: reel.id, day, views: 3, plays: 2 },
        { mediaId: reel.id, day: "2020-01-01", views: 50, plays: 50 },
      ])
      .run();
    f.db.insert(noteStatDaily).values({ noteId: n.id, day, views: 7 }).run();
    const get = async (q = "") => {
      const res = await f.app.request(`/api/stats${q}`, { headers: { cookie: f.cookie } });
      expect(res.status, q).toBe(200);
      return (await res.json()) as {
        total: { views: number; plays: number };
        series: { day: string; views: number; plays: number }[];
        top: { type: string; title: string; views: number; plays: number }[];
        byType: { type: string; views: number; plays: number }[];
      };
    };
    const all = await get();
    expect(all.series).toEqual([{ day, views: 14, plays: 2 }]);
    expect(all.top.map((t) => [t.type, t.title, t.views])).toEqual([
      ["note", "Mein Tweet", 7],
      ["image", "Bild", 4],
      ["reel", "Reel", 3],
    ]);
    expect(all.byType).toEqual([
      { type: "image", views: 4, plays: 0 },
      { type: "reel", views: 3, plays: 2 },
      { type: "video", views: 0, plays: 0 },
      { type: "podcast", views: 0, plays: 0 },
      { type: "note", views: 7, plays: 0 },
    ]);
    const reels = await get("?type=reel");
    expect(reels.series).toEqual([{ day, views: 3, plays: 2 }]);
    expect(reels.top.map((t) => t.title)).toEqual(["Reel"]);
    expect(reels.total).toEqual({ views: 53, plays: 52 });
    expect(reels.byType).toEqual(all.byType); // die Aufteilung zeigt immer alle Arten
    const notes = await get("?type=note");
    expect(notes.series).toEqual([{ day, views: 7, plays: 0 }]);
    expect(notes.top).toEqual([
      { mediaId: n.id, publicId: n.pid, type: "note", title: "Mein Tweet", views: 7, plays: 0 },
    ]);
    expect(notes.total).toEqual({ views: 7, plays: 0 });
    const imgOnly = await get("?type=image");
    expect(imgOnly.series).toEqual([{ day, views: 4, plays: 0 }]);
    // Einzelnes Medium: keine Tweets; type=note dazu ist ungültig
    expect((await get(`?mediaId=${reel.id}`)).series).toEqual([{ day, views: 3, plays: 2 }]);
    const bad = await f.app.request(`/api/stats?mediaId=${reel.id}&type=note`, {
      headers: { cookie: f.cookie },
    });
    expect(bad.status).toBe(400);
    expect(
      (await f.app.request("/api/stats?type=kaputt", { headers: { cookie: f.cookie } })).status,
    ).toBe(400);
  });
});
