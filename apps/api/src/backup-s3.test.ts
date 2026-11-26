import { mkdtempSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { describe, expect, it, vi } from "vitest";
import { backupTarget, backupName } from "@hysocial/db";
import type { ObjectStore } from "@hysocial/storage";
import { createApp } from "./app.ts";
import { openSecret, type S3Settings } from "./backup-target.ts";
import { createOwner, env, ORIGIN, OWNER, setup } from "./test-helpers.ts";

const SECRET = "geheimes-secret-ABCDEF123456";
const GOOD = {
  target: "s3",
  endpoint: "https://203.0.113.10",
  region: "eu-central-1",
  bucket: "mein-bucket",
  prefix: "sicherung",
  accessKey: "AKIAEXAMPLE",
  secret: SECRET,
};

/** S3 im Arbeitsspeicher; `fail` lässt jeden Aufruf mit einem SDK-ähnlichen Fehler scheitern (die Meldung trägt das Secret). */
function memory() {
  const objects = new Map<string, Buffer>();
  const seen: S3Settings[] = [];
  const state = { fail: null as null | Record<string, unknown> };
  const store: ObjectStore = {
    async put(key, body) {
      if (state.fail) throw Object.assign(new Error(`kaputt ${SECRET}`), state.fail);
      objects.set(key, Buffer.isBuffer(body) ? body : await buffer(body));
    },
    async get(key) {
      if (state.fail) throw Object.assign(new Error(`kaputt ${SECRET}`), state.fail);
      const b = objects.get(key);
      return b ? { stream: Readable.from(b), size: b.length } : null;
    },
    async delete(key) {
      if (state.fail) throw Object.assign(new Error(`kaputt ${SECRET}`), state.fail);
      objects.delete(key);
    },
    async list(prefix) {
      if (state.fail) throw Object.assign(new Error(`kaputt ${SECRET}`), state.fail);
      return [...objects]
        .filter(([k]) => k.startsWith(prefix))
        .map(([key, b]) => ({ key, size: b.length }));
    },
  };
  return { objects, seen, state, make: (c: S3Settings) => (seen.push(c), store) };
}

async function fixture(over: Record<string, unknown> = {}) {
  const t = setup();
  const o = await createOwner(t);
  const dataDir = mkdtempSync(join(tmpdir(), "hy-s3-"));
  const s3 = memory();
  const e = { ...env, DATA_DIR: dataDir, BACKUP_KEEP: 3, ...over };
  const app = createApp(e, t.db, { backupStore: s3.make });
  const send = (
    method: string,
    path: string,
    body?: unknown,
    o2: { reauth?: boolean; auth?: boolean } = {},
  ) =>
    app.request(path, {
      method,
      headers: {
        origin: ORIGIN,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(o2.auth === false ? {} : { cookie: o.cookie, "x-csrf-token": o.csrf }),
        ...(o2.reauth ? { "x-reauth-password": encodeURIComponent(OWNER.password) } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const save = (body: unknown = GOOD) =>
    send("PUT", "/api/settings/backup", body, { reauth: true });
  const dir = join(dataDir, "backups");
  return { ...t, ...s3, send, save, dir, dataDir };
}

describe("Sicherungsziel: Einstellung", () => {
  it("ohne Session 401; Standard ist der Server ohne Secret", async () => {
    const f = await fixture();
    expect((await f.send("GET", "/api/settings/backup", undefined, { auth: false })).status).toBe(
      401,
    );
    expect(await (await f.send("GET", "/api/settings/backup")).json()).toEqual({
      target: "local",
      endpoint: "",
      region: "us-east-1",
      bucket: "",
      prefix: "",
      accessKey: "",
      secretSet: false,
    });
  });

  it("S3 speichern braucht Re-Auth und CSRF; danach nie das Secret in Antworten, DB oder Log", async () => {
    const f = await fixture();
    expect((await f.send("PUT", "/api/settings/backup", GOOD)).status).toBe(403); // ohne Passwort
    expect((await f.send("PUT", "/api/settings/backup", GOOD, { auth: false })).status).toBe(401);
    expect(f.db.select().from(backupTarget).all()).toEqual([]);
    const logs = [
      vi.spyOn(console, "log").mockImplementation(() => undefined),
      vi.spyOn(console, "error").mockImplementation(() => undefined),
      vi.spyOn(console, "warn").mockImplementation(() => undefined),
    ];
    const res = await f.save();
    const logged = JSON.stringify(logs.map((l) => l.mock.calls));
    vi.restoreAllMocks();
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(JSON.parse(text)).toEqual({
      target: "s3",
      endpoint: "https://203.0.113.10",
      region: "eu-central-1",
      bucket: "mein-bucket",
      prefix: "sicherung/",
      accessKey: "AKIAEXAMPLE",
      secretSet: true,
    });
    expect(text).not.toContain(SECRET);
    expect(logged).not.toContain(SECRET);
    const get = await (await f.send("GET", "/api/settings/backup")).text();
    expect(get).not.toContain(SECRET);
    const row = f.db.select().from(backupTarget).get()!;
    expect(row.secretEnc).not.toContain(SECRET);
    expect(openSecret(env.CONFIG_KEY, row.secretEnc)).toBe(SECRET);
    expect(openSecret("anderer-config-key-xxxx", row.secretEnc)).toBeNull();
    expect(f.db.$client.serialize().toString("latin1")).not.toContain(SECRET);
    // Das Probeobjekt wurde angelegt und wieder entfernt
    expect(f.objects.size).toBe(0);
    expect(f.seen[0]).toMatchObject({
      secret: SECRET,
      bucket: "mein-bucket",
      prefix: "sicherung/",
    });
  });

  it("Speichern nur nach erfolgreichem Test: Fehler gibt 422 mit Grund, nichts wird gespeichert", async () => {
    const f = await fixture();
    f.state.fail = { name: "InvalidAccessKeyId" };
    const res = await f.save();
    expect(res.status).toBe(422);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "test_failed", reason: "auth" });
    expect(text).not.toContain(SECRET);
    expect(f.db.select().from(backupTarget).all()).toEqual([]);
  });

  it("Test ordnet Fehler zu (dns, auth, bucket, forbidden, other) und nennt nie Geheimnisse", async () => {
    const f = await fixture();
    const { target: _t, ...probe } = GOOD;
    void _t;
    const cases: [Record<string, unknown>, string][] = [
      [{ code: "ENOTFOUND" }, "dns"],
      [{ cause: { code: "EAI_AGAIN" } }, "dns"],
      [{ name: "SignatureDoesNotMatch" }, "auth"],
      [{ name: "InvalidAccessKeyId" }, "auth"],
      [{ name: "NoSuchBucket" }, "bucket"],
      [{ name: "AccessDenied" }, "forbidden"],
      [{ $metadata: { httpStatusCode: 403 } }, "forbidden"],
      [{ name: "InternalError" }, "other"],
      [{ code: "ECONNREFUSED" }, "other"],
    ];
    for (const [fail, reason] of cases) {
      f.state.fail = fail;
      const res = await f.send("POST", "/api/settings/backup/test", probe);
      const text = await res.text();
      expect(res.status).toBe(200);
      expect(JSON.parse(text), JSON.stringify(fail)).toEqual({ ok: false, reason });
      expect(text).not.toContain(SECRET);
    }
    f.state.fail = null;
    expect(await (await f.send("POST", "/api/settings/backup/test", probe)).json()).toEqual({
      ok: true,
    });
  });

  it("Endpunkt: nur http(s) ohne Zugangsdaten; private und Loopback-Ziele nur mit ausdrücklicher Erlaubnis", async () => {
    const f = await fixture();
    const { target: _t, ...probe } = GOOD;
    void _t;
    const bad = [
      "ftp://203.0.113.10",
      "file:///etc/passwd",
      "http://nutzer:pw@203.0.113.10",
      "https://203.0.113.10?x=1",
      "kein-url",
    ];
    for (const endpoint of bad) {
      const res = await f.send("POST", "/api/settings/backup/test", { ...probe, endpoint });
      expect(res.status, endpoint).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid", reason: "endpoint_invalid" });
    }
    for (const endpoint of [
      "http://127.0.0.1:9000",
      "http://localhost:9000",
      "http://[::1]:9000",
      "http://169.254.169.254",
      "http://10.0.0.5",
      "http://192.168.1.2",
      "http://0.0.0.0",
      "http://[::ffff:127.0.0.1]",
    ]) {
      const res = await f.send("POST", "/api/settings/backup/test", { ...probe, endpoint });
      expect(res.status, endpoint).toBe(400);
      expect(await res.json()).toEqual({ error: "invalid", reason: "endpoint_private" });
      expect((await f.save({ ...GOOD, endpoint })).status, endpoint).toBe(400);
    }
    expect(f.seen).toHaveLength(0); // nie ein Verbindungsversuch
    const open = await fixture({ BACKUP_S3_ALLOW_PRIVATE: true });
    const ok = await open.send("POST", "/api/settings/backup/test", {
      ...probe,
      endpoint: "http://127.0.0.1:9000",
    });
    expect(await ok.json()).toEqual({ ok: true });
  });

  it("Eingaben: Präfix mit .., ungültiger Bucket oder fehlendes Secret: 400", async () => {
    const f = await fixture();
    const { target: _t, ...probe } = GOOD;
    void _t;
    for (const [over, status] of [
      [{ prefix: "../etc" }, 400],
      [{ prefix: "a//b" }, 400],
      [{ bucket: "x" }, 400],
      [{ bucket: "mit leerzeichen" }, 400],
      [{ accessKey: "" }, 400],
      [{ secret: undefined }, 400], // nichts gespeichert, also kein altes Secret
      [{ extra: 1 }, 400],
    ] as const) {
      const res = await f.send("POST", "/api/settings/backup/test", { ...probe, ...over });
      expect(res.status, JSON.stringify(over)).toBe(status);
    }
  });

  it("ohne neues Secret gilt das gespeicherte, aber nur bei gleichem Endpunkt und Access Key", async () => {
    const f = await fixture();
    expect((await f.save()).status).toBe(200);
    f.seen.length = 0;
    const { secret: _s, ...noSecret } = GOOD;
    void _s;
    expect((await f.save({ ...noSecret, bucket: "anderer-bucket" })).status).toBe(200);
    expect(f.seen.at(-1)).toMatchObject({ secret: SECRET, bucket: "anderer-bucket" });
    for (const over of [{ endpoint: "https://203.0.113.99" }, { accessKey: "ANDERER" }]) {
      const res = await f.save({ ...noSecret, ...over });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "secret_required" });
    }
    expect(f.seen.every((c) => c.endpoint === "https://203.0.113.10")).toBe(true);
  });

  it("zurück auf den Server: ohne Re-Auth möglich, S3-Angaben bleiben gespeichert", async () => {
    const f = await fixture();
    await f.save();
    const res = await f.send("PUT", "/api/settings/backup", { target: "local" }, { reauth: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      target: "local",
      bucket: "mein-bucket",
      secretSet: true,
    });
  });
});

describe("Sicherungen je Ort", () => {
  const stamp = (d: Date) => backupName(d).slice("hysocial-".length, -".db".length);
  const seedServer = (dir: string, d: Date) => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, backupName(d)), "server-daten");
  };

  it("neue Sicherung geht an S3 (mit Präfix), die lokale Kopie wird entfernt, Status ok", async () => {
    const f = await fixture();
    await f.save();
    const res = await f.send("POST", "/api/backup/run");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      item: { createdAt: string; sizeBytes: number };
      location: string;
    };
    expect(body.location).toBe("s3");
    const keys = [...f.objects.keys()];
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(/^sicherung\/hysocial-\d{8}T\d{9}Z\.db$/);
    expect(f.objects.get(keys[0]!)!.subarray(0, 15).toString()).toBe("SQLite format 3");
    expect(
      readdirSync(join(f.dataDir, "tmp", "backup-s3")).filter((n) => n !== "status.json"),
    ).toEqual([]);
    expect(readdirSync(f.dir).filter((n) => n.endsWith(".db"))).toEqual([]);
    const list = (await (await f.send("GET", "/api/backups")).json()) as {
      items: { id: string; location: string; sizeBytes: number }[];
      last: { ok: boolean };
      target: string;
      s3Error: string | null;
    };
    expect(list).toMatchObject({ target: "s3", s3Error: null, last: { ok: true } });
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ location: "s3", sizeBytes: body.item.sizeBytes });
  });

  it("Zielwechsel verschiebt nichts: Liste zeigt beide Orte, neue Läufe gehen an das neue Ziel", async () => {
    const f = await fixture();
    seedServer(f.dir, new Date("2026-01-01T00:00:00.000Z"));
    await f.save();
    await f.send("POST", "/api/backup/run");
    await f.send("PUT", "/api/settings/backup", { target: "local" }, { reauth: true });
    expect(
      ((await (await f.send("POST", "/api/backup/run")).json()) as { location: string }).location,
    ).toBe("server");
    const items = (
      (await (await f.send("GET", "/api/backups")).json()) as {
        items: { location: string; createdAt: string }[];
      }
    ).items;
    expect(items.map((i) => i.location).sort()).toEqual(["s3", "server", "server"]);
    expect(items.map((i) => i.createdAt)).toEqual(
      [...items.map((i) => i.createdAt)].sort().reverse(),
    );
    expect(f.objects.size).toBe(1);
  });

  it("Aufbewahrung gilt je Ort; fremde Objekte und andere Präfixe bleiben unberührt", async () => {
    const f = await fixture(); // BACKUP_KEEP 3
    await f.save();
    for (const m of [1, 2, 3, 4])
      f.objects.set(`sicherung/${backupName(new Date(Date.UTC(2026, 0, m)))}`, Buffer.from("x"));
    f.objects.set("sicherung/notizen.txt", Buffer.from("x"));
    f.objects.set(`andere/${backupName(new Date(Date.UTC(2020, 0, 1)))}`, Buffer.from("x"));
    f.objects.set(`sicherung/tief/${backupName(new Date(Date.UTC(2020, 0, 1)))}`, Buffer.from("x"));
    seedServer(f.dir, new Date("2020-01-01T00:00:00.000Z"));
    await f.send("POST", "/api/backup/run");
    const names = [...f.objects.keys()].sort();
    expect(names).toHaveLength(3 + 3); // 3 Sicherungen + 3 fremde
    expect(names).toContain("sicherung/notizen.txt");
    expect(names.filter((n) => /^sicherung\/hysocial-/.test(n))).toHaveLength(3);
    expect(readdirSync(f.dir).filter((n) => n.endsWith(".db"))).toHaveLength(1); // Server-Ort unverändert
  });

  it("S3-Fehler beim Sichern: 500 backup_failed, Status failed mit Code, kein Absturz, keine Reste", async () => {
    const f = await fixture();
    await f.save();
    f.state.fail = { name: "AccessDenied" };
    const res = await f.send("POST", "/api/backup/run");
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "backup_failed" });
    expect(text).not.toContain(SECRET);
    f.state.fail = null;
    const st = (await (await f.send("GET", "/api/backups")).json()) as {
      last: { ok: boolean; error?: string };
    };
    expect(st.last).toMatchObject({ ok: false, error: "s3_forbidden" });
    expect(
      readdirSync(join(f.dataDir, "tmp", "backup-s3")).filter((n) => n !== "status.json"),
    ).toEqual([]);
    expect((await f.send("POST", "/api/backup/run")).status).toBe(200); // danach geht es wieder
  });

  it("Liste: S3 nicht erreichbar zeigt den Server-Teil und s3Error", async () => {
    const f = await fixture();
    seedServer(f.dir, new Date("2026-01-01T00:00:00.000Z"));
    await f.save();
    f.state.fail = { code: "ENOTFOUND" };
    const list = (await (await f.send("GET", "/api/backups")).json()) as {
      items: unknown[];
      s3Error: string;
    };
    expect(list.items).toHaveLength(1);
    expect(list.s3Error).toBe("dns");
  });

  it("Download je Ort braucht Re-Auth; Löschen je Ort; ungültige Kennungen und Orte: 404", async () => {
    const f = await fixture();
    const d = new Date("2026-01-01T00:00:00.000Z");
    seedServer(f.dir, d);
    await f.save();
    f.objects.set(`sicherung/${backupName(d)}`, Buffer.from("s3-daten"));
    const s = stamp(d);
    const dl = (loc: string, id: string, reauth = true) =>
      f.send("GET", `/api/backups/${loc}/${id}/download`, undefined, { reauth });
    expect((await dl("server", s, false)).status).toBe(403);
    const a = await dl("server", s);
    expect(a.status).toBe(200);
    expect(a.headers.get("content-disposition")).toBe(`attachment; filename="${backupName(d)}"`);
    expect(await a.text()).toBe("server-daten");
    expect(await (await dl("s3", s)).text()).toBe("s3-daten");
    for (const [loc, id] of [
      ["ftp", s],
      ["server", ".."],
      ["server", "..%2Fhysocial"],
      ["server", "20200101T000000000Z"],
      ["s3", "20200101T000000000Z"],
      ["server", `${s}.db`],
    ])
      expect((await dl(loc!, id!)).status, `${loc}/${id}`).toBe(404);
    expect((await f.send("DELETE", `/api/backups/server/${s}`)).status).toBe(403); // ohne Passwort
    expect((await f.send("PUT", "/api/settings/backup", { target: "local" })).status).toBe(403);
    expect(
      (await f.send("DELETE", `/api/backups/server/${s}`, undefined, { reauth: true })).status,
    ).toBe(204);
    expect(
      (await f.send("DELETE", `/api/backups/server/${s}`, undefined, { reauth: true })).status,
    ).toBe(404);
    expect(
      (await f.send("DELETE", `/api/backups/s3/${s}`, undefined, { reauth: true })).status,
    ).toBe(204);
    expect(f.objects.size).toBe(0);
    expect(
      (await f.send("DELETE", `/api/backups/s3/${s}`, undefined, { reauth: true })).status,
    ).toBe(404);
    expect(
      (await f.send("DELETE", `/api/backups/server/${s}`, undefined, { auth: false })).status,
    ).toBe(401);
  });
});
