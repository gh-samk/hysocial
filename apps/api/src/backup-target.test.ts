import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { describe, expect, it } from "vitest";
import { backupName, backupTarget, openDb } from "@hysocial/db";
import type { ObjectStore } from "@hysocial/storage";
import {
  checkEndpoint,
  classify,
  guardedLookup,
  isPrivateIp,
  normalizePrefix,
  openSecret,
  runScheduledBackup,
  sealSecret,
  stampOf,
  testStore,
  type S3Settings,
} from "./backup-target.ts";

const KEY = "ein-config-key-mit-genug-laenge";

describe("Secret verschlüsseln", () => {
  it("Roundtrip; zufälliger IV; falscher Schlüssel, Manipulation und Fremdformat geben null", () => {
    const a = sealSecret(KEY, "geheim");
    const b = sealSecret(KEY, "geheim");
    expect(a).not.toBe(b);
    expect(a).not.toContain("geheim");
    expect(openSecret(KEY, a)).toBe("geheim");
    expect(openSecret(KEY + "x", a)).toBeNull();
    expect(openSecret(KEY, a.slice(0, -2) + (a.endsWith("AA") ? "BB" : "AA"))).toBeNull();
    for (const x of ["", "klartext", "v1:", "v2:abc"]) expect(openSecret(KEY, x)).toBeNull();
  });
});

describe("Endpunkt prüfen", () => {
  const dns = (map: Record<string, string[]>) => async (h: string) => {
    if (!map[h]) throw Object.assign(new Error("nx"), { code: "ENOTFOUND" });
    return map[h];
  };
  it("normalisiert öffentliche Adressen und lehnt Zugangsdaten, Schemata und Query ab", async () => {
    const r = dns({ "s3.example.org": ["93.184.216.34"] });
    expect(await checkEndpoint(" https://s3.example.org:9000/pfad/ ", false, r)).toEqual({
      ok: true,
      endpoint: "https://s3.example.org:9000/pfad",
    });
    for (const x of [
      "ftp://s3.example.org",
      "gopher://x",
      "https://u:p@s3.example.org",
      "https://s3.example.org#x",
      "https://",
      "",
    ])
      expect(await checkEndpoint(x, false, r), x).toEqual({ ok: false, error: "endpoint_invalid" });
  });

  it("private Ziele auch über den DNS-Namen (jede Adresse zählt); mit Erlaubnis zulässig", async () => {
    const r = dns({ "intern.example": ["93.184.216.34", "10.0.0.7"], minio: ["172.18.0.3"] });
    expect(await checkEndpoint("http://intern.example", false, r)).toEqual({
      ok: false,
      error: "endpoint_private",
    });
    expect(await checkEndpoint("http://minio:9000", false, r)).toEqual({
      ok: false,
      error: "endpoint_private",
    });
    expect(await checkEndpoint("http://minio:9000", true, r)).toEqual({
      ok: true,
      endpoint: "http://minio:9000",
    });
  });

  it("Namen ohne Auflösung: dns", async () => {
    expect(await checkEndpoint("https://gibt-es-nicht.example", false, dns({}))).toEqual({
      ok: false,
      error: "dns",
    });
  });

  it("private Adressbereiche", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.0.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "::",
      "fd00::1",
      "fe80::1",
      "::ffff:10.0.0.1",
      "::ffff:7f00:1",
      "224.0.0.1",
    ])
      expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "172.32.0.1", "203.0.113.10", "93.184.216.34", "2606:4700::1111"])
      expect(isPrivateIp(ip), ip).toBe(false);
  });
});

describe("Präfix und Fehlergruppen", () => {
  it("Präfix: normalisiert, ohne .. und //", () => {
    expect(normalizePrefix("")).toBe("");
    expect(normalizePrefix(" /sicherung/db/ ")).toBe("sicherung/db/");
    for (const x of ["..", "a/../b", "a//b", "a b", "ä", "x".repeat(201)])
      expect(normalizePrefix(x), x).toBeNull();
  });
  it("classify: nie die Meldung, nur die Gruppe", () => {
    expect(classify(new Error("irgendwas mit AKIA und Secret"))).toBe("other");
    expect(classify(undefined)).toBe("other");
    expect(classify({ name: "NoSuchBucket" })).toBe("bucket");
    expect(classify({ $metadata: { httpStatusCode: 401 } })).toBe("auth");
  });
});

/** Speicher im Arbeitsspeicher; put/get/delete/list einzeln abschaltbar. */
function memory(broken: Partial<Record<"put" | "get" | "delete" | "list", unknown>> = {}) {
  const objects = new Map<string, Buffer>();
  const guard = (k: keyof typeof broken) => {
    if (broken[k]) throw Object.assign(new Error("x"), broken[k]);
  };
  const store: ObjectStore = {
    async put(key, body) {
      guard("put");
      objects.set(key, Buffer.isBuffer(body) ? body : await buffer(body));
    },
    async get(key) {
      guard("get");
      const b = objects.get(key);
      return b ? { stream: Readable.from(b), size: b.length } : null;
    },
    async delete(key) {
      guard("delete");
      objects.delete(key);
    },
    async list(prefix) {
      guard("list");
      return [...objects]
        .filter(([k]) => k.startsWith(prefix))
        .map(([key, b]) => ({ key, size: b.length }));
    },
  };
  return { objects, store };
}

describe("Verbindungstest", () => {
  it("Schreiben, Lesen, Löschen; das Probeobjekt bleibt nicht liegen", async () => {
    const m = memory();
    expect(await testStore(m.store, "p/")).toEqual({ ok: true });
    expect(m.objects.size).toBe(0);
  });
  it("Fehler beim Lesen oder Löschen: Gruppe, Probeobjekt wird trotzdem entfernt versucht", async () => {
    expect(await testStore(memory({ get: { name: "AccessDenied" } }).store, "")).toEqual({
      ok: false,
      reason: "forbidden",
    });
    expect(await testStore(memory({ put: { name: "NoSuchBucket" } }).store, "")).toEqual({
      ok: false,
      reason: "bucket",
    });
    const m = memory({ delete: { name: "AccessDenied" } });
    expect(await testStore(m.store, "")).toEqual({ ok: false, reason: "forbidden" });
  });
});

describe("Zeitplan des Workers (runScheduledBackup)", () => {
  const cfg = (db: ReturnType<typeof openDb>, target: "local" | "s3") =>
    db
      .insert(backupTarget)
      .values({
        id: 1,
        target,
        endpoint: "https://203.0.113.10",
        region: "r",
        bucket: "bucket",
        prefix: "p/",
        accessKey: "AK",
        secretEnc: sealSecret(KEY, "sec"),
        updatedAt: new Date(),
      })
      .run();
  const env = () => ({ DATA_DIR: mkdtempSync(join(tmpdir(), "hy-sched-")), CONFIG_KEY: KEY });
  const now = new Date("2026-06-01T12:00:00.000Z");

  it("S3: neueste Sicherung jünger als 23 h: kein Lauf; älter oder keine: Lauf, Upload und Aufbewahrung", async () => {
    const db = openDb(":memory:");
    cfg(db, "s3");
    const m = memory();
    const make = (c: S3Settings) => (c.secret === "sec" ? m.store : (null as never));
    m.objects.set(`p/${backupName(new Date(now.getTime() - 22 * 3600_000))}`, Buffer.from("x"));
    expect(await runScheduledBackup(env(), db, 7, make, now)).toBeNull();
    m.objects.clear();
    m.objects.set(`p/${backupName(new Date(now.getTime() - 24 * 3600_000))}`, Buffer.from("x"));
    const r = await runScheduledBackup(env(), db, 1, make, now);
    expect(r).toMatchObject({ location: "s3" });
    expect([...m.objects.keys()].map((k) => stampOf(k.slice(2)))).toEqual([stampOf(r!.name)]); // keep 1
    // Liste kaputt: gilt als fällig und der Fehler landet im Status statt in einem Absturz
    const broken = memory({ list: { name: "AccessDenied" }, put: { name: "AccessDenied" } });
    await expect(runScheduledBackup(env(), db, 7, () => broken.store, now)).rejects.toThrow(
      "s3_forbidden",
    );
  });

  it("Server: wie bisher nach 23 h", async () => {
    const db = openDb(":memory:");
    const e = env();
    expect(await runScheduledBackup(e, db, 7, undefined, now)).toMatchObject({
      location: "server",
    });
    expect(
      await runScheduledBackup(e, db, 7, undefined, new Date(now.getTime() + 3600_000)),
    ).toBeNull();
  });
});

describe("guardedLookup (DNS-Rebinding beim Verbinden)", () => {
  const look = (host: string, all: boolean) =>
    new Promise<NodeJS.ErrnoException | null>((res) =>
      guardedLookup(host, { all } as never, (err) => res(err)),
    );
  it("lehnt einen Namen ab, der auf Loopback auflöst, auch bei all: true", async () => {
    expect((await look("localhost", false))?.code).toBe("EPRIVATE");
    expect((await look("localhost", true))?.code).toBe("EPRIVATE");
  });
  it("reicht Auflösungsfehler unverändert durch", async () => {
    expect((await look("gibt-es.invalid", false))?.code).toMatch(/ENOTFOUND|EAI_AGAIN/);
  });
});
