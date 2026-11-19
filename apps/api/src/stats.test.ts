import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { instanceProfile, media, mediaFile, owner, statDaily } from "@hysocial/db";
import { localStorage, storageKey, type Storage } from "@hysocial/storage";
import { createApp } from "./app.ts";
import { publicId } from "./media/domain.ts";
import { signUnlock } from "./media/signing.ts";
import { internalToken } from "./stats.ts";
import { createOwner, env, ORIGIN, setup } from "./test-helpers.ts";

const BROWSER =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15";
const TEST_IP = "198.51.100.77";
const BODY = "0123456789";
const HEADERS = { "x-internal": internalToken(env) };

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
  const hit = (pid: string, init: { ua?: string | null; cookie?: string; headers?: object } = {}) =>
    app.request(`/api/internal/hit/${pid}`, {
      method: "POST",
      headers: {
        origin: ORIGIN,
        ...(init.headers ?? HEADERS),
        ...(init.ua === null ? {} : { "user-agent": init.ua ?? BROWSER }),
        ...(init.cookie ? { cookie: init.cookie } : {}),
        "x-forwarded-for": TEST_IP,
      },
    });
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
      const res = await f.hit(pid);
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

  it("Deckel: höchstens 600 Zähler je Medium und Minute", async () => {
    const f = await fixture();
    const { id, pid } = await f.add();
    const other = await f.add();
    for (let i = 0; i < 605; i++) await f.hit(pid);
    await f.hit(other.pid);
    expect(f.total("views", id)).toBe(600);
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
    expect((await f.file(pid, "", { headers: { range: "bytes=0-" } })).status).toBe(206);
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
