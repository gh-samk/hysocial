import { createHash, randomFillSync, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_COVER_B64, readArchive, writeArchive, type Manifest } from "@hysocial/archive";
import {
  aiToken,
  collection,
  collectionItem,
  credential,
  instanceProfile,
  job,
  media,
  mediaFile,
  mediaTag,
  note,
  owner,
} from "@hysocial/db";
import { localStorage, storageKey } from "@hysocial/storage";
import { createApp } from "../app.ts";
import { publicId } from "../media/domain.ts";
import { hashSecret } from "../password.ts";
import { createOwner, env, ORIGIN, OWNER, setup } from "../test-helpers.ts";
import { exportArchive } from "./export.ts";
import { LOCK_MAX_MS } from "./routes.ts";

const socket = { incoming: { socket: { remoteAddress: "10.0.0.2" } } };
const MB = 1024 * 1024;
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const concat = async (it: AsyncIterable<Uint8Array>) => {
  const out: Buffer[] = [];
  for await (const c of it) out.push(Buffer.from(c));
  return Buffer.concat(out);
};

/** Eine vollständige Instanz: eigene DB, eigenes DATA_DIR, eigener Storage, angemeldeter Besitzer. */
async function instance(over: { MAX_IMPORT_MB?: number; MAX_UPLOAD_MB?: number } = {}) {
  const t = setup();
  const o = await createOwner(t);
  const dataDir = mkdtempSync(join(tmpdir(), "hy-ops-data-"));
  const storage = localStorage(mkdtempSync(join(tmpdir(), "hy-ops-media-")));
  const app = createApp({ ...env, DATA_DIR: dataDir, ...over }, t.db, { storage });
  const ownerId = t.db.select().from(owner).get()!.id;
  type Init = {
    body?: BodyInit;
    signal?: AbortSignal;
    reauth?: string | false;
    cookie?: string;
    csrf?: string;
  };
  const send = (method: string, path: string, i: Init = {}) =>
    app.request(
      path,
      {
        method,
        headers: {
          origin: ORIGIN,
          "x-forwarded-for": "203.0.113.9",
          cookie: i.cookie ?? o.cookie,
          "x-csrf-token": i.csrf ?? o.csrf,
          ...(i.reauth === false ? {} : { "x-reauth-password": i.reauth ?? OWNER.password }),
        },
        body: i.body,
        signal: i.signal,
        // @ts-expect-error Node verlangt duplex bei Stream-Bodys
        duplex: "half",
      },
      socket,
    );
  const add = async (
    over: Partial<typeof media.$inferInsert> & { content?: string; tags?: string[] } = {},
  ) => {
    const { content = "inhalt-" + randomUUID(), tags = [], ...m } = over;
    const id = randomUUID();
    const at = new Date();
    t.db
      .insert(media)
      .values({
        id,
        ownerId,
        publicId: publicId(),
        type: "video",
        title: "Titel",
        visibility: "public",
        status: "ready",
        publishedAt: at,
        createdAt: at,
        updatedAt: at,
        ...m,
      })
      .run();
    if (m.status === undefined || m.status === "ready") {
      const key = storageKey(id, "original", "mp4");
      await storage.put(key, Readable.from([content]), Buffer.byteLength(content));
      t.db
        .insert(mediaFile)
        .values({
          id: randomUUID(),
          ownerId,
          mediaId: id,
          variant: "original",
          storageKey: key,
          mime: "video/mp4",
          sizeBytes: Buffer.byteLength(content),
        })
        .run();
      // Variante, die nie im Archiv landen darf
      const wk = storageKey(id, "web", "mp4");
      await storage.put(wk, Readable.from(["VARIANTE"]), 8);
      t.db
        .insert(mediaFile)
        .values({
          id: randomUUID(),
          ownerId,
          mediaId: id,
          variant: "web",
          storageKey: wk,
          mime: "video/mp4",
          sizeBytes: 8,
        })
        .run();
    }
    if (tags.length)
      t.db
        .insert(mediaTag)
        .values(tags.map((tag) => ({ mediaId: id, ownerId, tag })))
        .run();
    return id;
  };
  const archive = () => concat(exportArchive(t.db, storage, "9.9.9"));
  const uploads = () => {
    const d = join(dataDir, "tmp", "uploads");
    return existsSync(d) ? readdirSync(d) : [];
  };
  const importTmp = () => {
    const d = join(dataDir, "tmp", "import");
    return existsSync(d) ? readdirSync(d) : [];
  };
  return { ...t, ...o, app, ownerId, storage, dataDir, send, add, archive, uploads, importTmp };
}

type Inst = Awaited<ReturnType<typeof instance>>;

/** Manifest-JSON + Dateien direkt als TAR, ohne Schema-Prüfung des Writers. */
const rawArchive = (manifest: unknown, files: [string, Buffer][] = []) => {
  const m = Buffer.from(JSON.stringify(manifest));
  return concat(
    writeArchive([
      { name: "manifest.json", size: m.length, source: [m] },
      ...files.map(([name, b]) => ({ name, size: b.length, source: [b] })),
    ]),
  );
};

/** Manifest eines Archivs (erster TAR-Eintrag, 512-Byte-Kopf davor). */
const readManifest = async (tar: Buffer) => {
  const size = parseInt(tar.toString("latin1", 124, 135), 8);
  return JSON.parse(tar.subarray(512, 512 + size).toString("utf8")) as Manifest;
};

const baseManifest = (over: Partial<Manifest> = {}) => ({
  format: "hysocial-archive",
  version: 1,
  exportedAt: new Date().toISOString(),
  appVersion: "9.9.9",
  media: [],
  skipped: [],
  collections: [],
  settings: null,
  ...over,
});

const entry = (pid: string, data: Buffer, size = data.length, hash = sha(data)) => ({
  publicId: pid,
  type: "video",
  title: "T",
  description: "",
  visibility: "public",
  publishedAt: null,
  season: null,
  episode: null,
  explicit: false,
  tags: [],
  file: { path: `media/${pid}/original.mp4`, size, sha256: hash, mime: "text/plain" },
});

/** Ersetzt den Namen des ersten Medien-Eintrags und rechnet die Header-Prüfsumme neu. */
function renameFirstMedia(tar: Buffer, name: string) {
  const out = Buffer.from(tar);
  for (let off = 0; off < out.length; off += 512) {
    if (out.toString("latin1", off, off + 6) !== "media/") continue;
    out.fill(0, off, off + 100);
    out.write(name, off);
    out.fill(0x20, off + 148, off + 156);
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += out[off + i]!;
    out.write(sum.toString(8).padStart(6, "0") + "\0 ", off + 148, "latin1");
    return out;
  }
  throw new Error("kein Medien-Eintrag");
}

afterEach(() => vi.useRealTimers());

const ticket = async (i: Inst, o = {}) =>
  ((await (await i.send("POST", "/api/export/ticket", o)).json()) as { ticket: string }).ticket;

describe("Export", () => {
  it("ohne Session 401, ohne Re-Auth oder mit falschem Passwort 403 reauth", async () => {
    const i = await instance();
    expect((await i.send("POST", "/api/export/ticket", { cookie: "session=x" })).status).toBe(401);
    expect(
      (await i.send("GET", "/api/export/download?ticket=x", { cookie: "session=x" })).status,
    ).toBe(401);
    for (const reauth of [false as const, "falsch-falsch-falsch"]) {
      const res = await i.send("POST", "/api/export/ticket", { reauth });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "reauth" });
    }
  });

  it("Passwort mit Zeichen über U+00FF kommt percent-kodiert an; ungültige Kodierung ist 403, nie 500", async () => {
    const i = await instance();
    const pw = "pässwörd-日本語-🔑";
    i.db
      .update(credential)
      .set({ secret: await hashSecret(pw) })
      .run();
    const ok = await i.send("POST", "/api/export/ticket", { reauth: encodeURIComponent(pw) });
    expect(ok.status).toBe(200);
    for (const reauth of ["%E0%A4%A", "%", encodeURIComponent(pw).slice(0, -1)]) {
      const res = await i.send("POST", "/api/export/ticket", { reauth });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "reauth" });
    }
  });

  it("Download: Manifest zuerst, Originale mit SHA-256, keine Geheimnisse, keine Varianten, password wird private", async () => {
    const i = await instance();
    const a = await i.add({ title: "Offen", tags: ["reise", "wald"], content: "AAAA" });
    const p = await i.add({
      title: "Geheim",
      visibility: "password",
      passwordHash: "ARGON2-HASH-GEHEIM",
    });
    await i.add({ status: "processing", visibility: "private" });
    const col = randomUUID();
    i.db
      .insert(collection)
      .values({
        id: col,
        ownerId: i.ownerId,
        publicId: publicId(),
        title: "Reise",
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run();
    i.db
      .insert(collectionItem)
      .values([
        { collectionId: col, mediaId: p, ownerId: i.ownerId, position: 0 },
        { collectionId: col, mediaId: a, ownerId: i.ownerId, position: 1 },
      ])
      .run();
    const res = await i.send("GET", `/api/export/download?ticket=${await ticket(i)}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="hysocial-export-\d{4}-\d{2}-\d{2}\.tar"$/,
    );
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.toString("latin1", 0, 13)).toBe("manifest.json");
    for (const secret of [
      "ARGON2-HASH-GEHEIM",
      "argon2",
      env.SESSION_SECRET,
      OWNER.email,
      "VARIANTE",
      "$argon2",
    ])
      expect(bytes.includes(secret)).toBe(false);

    let manifest!: Manifest;
    const bodies: string[] = [];
    for await (const item of readArchive(Readable.from([bytes]), {
      maxFileBytes: MB,
      maxTotalBytes: 10 * MB,
    })) {
      if (item.kind === "manifest") manifest = item.manifest;
      else bodies.push((await concat(item.body)).toString()); // wirft bei falscher SHA-256
    }
    expect(manifest.media.map((m) => [m.title, m.visibility]).sort()).toEqual([
      ["Geheim", "private"],
      ["Offen", "public"],
    ]);
    expect(manifest.media.find((m) => m.title === "Offen")!.tags).toEqual(["reise", "wald"]);
    expect(manifest.skipped).toHaveLength(1);
    expect(manifest.skipped[0]!.reason).toBe("processing");
    expect(bodies).toHaveLength(2);
    expect(manifest.collections[0]!.items).toEqual(
      [p, a].map(
        (id) =>
          manifest.media.find(
            (m) => m.publicId === i.db.select().from(media).where(eq(media.id, id)).get()!.publicId,
          )!.publicId,
      ),
    );
  });

  it("Ticket: zweite Benutzung, fremde Session, abgelaufen und erfunden liefern 404", async () => {
    const i = await instance();
    await i.add();
    const t1 = await ticket(i);
    expect((await i.send("GET", `/api/export/download?ticket=${t1}`)).status).toBe(200);
    expect((await i.send("GET", `/api/export/download?ticket=${t1}`)).status).toBe(404);
    expect((await i.send("GET", "/api/export/download?ticket=erfunden")).status).toBe(404);

    const t2 = await ticket(i);
    const other = await i.call("POST", "/api/auth/login", {
      email: OWNER.email,
      password: OWNER.password,
    });
    const cookie = other.headers.get("set-cookie")!.split(";")[0]!;
    expect((await i.send("GET", `/api/export/download?ticket=${t2}`, { cookie })).status).toBe(404);
    expect((await i.send("GET", `/api/export/download?ticket=${t2}`)).status).toBe(404); // verbrannt

    const t3 = await ticket(i);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 61_000);
    expect((await i.send("GET", `/api/export/download?ticket=${t3}`)).status).toBe(404);
  });

  it("Fehlversuche einer fremden IP auf das Konto sperren das Export-Ticket des Besitzers nicht", async () => {
    const i = await instance();
    for (let n = 0; n < 10; n++)
      await i.call(
        "POST",
        "/api/auth/login",
        { email: OWNER.email, password: "falsch-falsch-falsch" },
        { ip: "192.0.2.10" },
      );
    expect((await i.send("POST", "/api/export/ticket")).status).toBe(200);
  });

  it("fehlendes Original: 409 missing_original mit publicId, vor dem Strom; Ticket verbraucht", async () => {
    const i = await instance();
    await i.add();
    const id = await i.add();
    const pid = i.db.select().from(media).where(eq(media.id, id)).get()!.publicId;
    const orig = i.db
      .select()
      .from(mediaFile)
      .where(eq(mediaFile.mediaId, id))
      .all()
      .find((f) => f.variant === "original")!;
    await i.storage.delete(orig.storageKey);
    const tk = await ticket(i);
    const res = await i.send("GET", `/api/export/download?ticket=${tk}`);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "missing_original", publicId: pid });
    expect((await i.send("GET", `/api/export/download?ticket=${tk}`)).status).toBe(404);
  });

  it("Notiz mit nicht konformer publicId: 409 invalid_note vor dem Strom", async () => {
    const i = await instance();
    await i.add();
    const at = new Date();
    i.db
      .insert(note)
      .values({
        id: randomUUID(),
        ownerId: i.db.select().from(media).get()!.ownerId,
        publicId: "KAPUTT",
        body: "x",
        visibility: "private",
        createdAt: at,
        updatedAt: at,
      })
      .run();
    const res = await i.send("GET", `/api/export/download?ticket=${await ticket(i)}`);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "invalid_note", publicId: "KAPUTT" });
  });

  it("Ticket-Antwort ist no-store; mehr als 5 Tickets pro Stunde: 429", async () => {
    const i = await instance();
    const first = await i.send("POST", "/api/export/ticket");
    expect(first.headers.get("cache-control")).toBe("no-store");
    for (let n = 1; n < 5; n++)
      expect((await i.send("POST", "/api/export/ticket")).status).toBe(200);
    expect((await i.send("POST", "/api/export/ticket")).status).toBe(429);
  });

  it("nur ein Download gleichzeitig; nach Abbruch des Clients wieder frei", async () => {
    const i = await instance();
    await i.add();
    const first = await i.send("GET", `/api/export/download?ticket=${await ticket(i)}`);
    expect((await i.send("GET", `/api/export/download?ticket=${await ticket(i)}`)).status).toBe(
      429,
    );
    await first.body!.cancel();
    await vi.waitFor(async () =>
      expect((await i.send("GET", `/api/export/download?ticket=${await ticket(i)}`)).status).toBe(
        200,
      ),
    );
  });
});

describe("Sperren bei Abbruch", () => {
  const post = async (i: Inst, body: BodyInit, signal?: AbortSignal) =>
    i.send("POST", "/api/import", { body, signal });
  /** Body, der nach dem ersten Stück ewig hängt (wie ein Client, der nichts mehr sendet). */
  const hanging = (first: Uint8Array) => {
    let reading!: () => void;
    const started = new Promise<void>((r) => (reading = r));
    const body = new ReadableStream<Uint8Array>({
      start: (ctrl) => ctrl.enqueue(first),
      pull: () => {
        reading();
        return new Promise<void>(() => undefined);
      },
    });
    return { body, started };
  };

  it("Export: Abbruch des Requests gibt die Sperre frei", async () => {
    const i = await instance();
    await i.add();
    const ctl = new AbortController();
    const first = await i.send("GET", `/api/export/download?ticket=${await ticket(i)}`, {
      signal: ctl.signal,
    });
    expect(first.status).toBe(200);
    expect((await i.send("GET", `/api/export/download?ticket=${await ticket(i)}`)).status).toBe(
      429,
    );
    ctl.abort();
    await vi.waitFor(async () =>
      expect((await i.send("GET", `/api/export/download?ticket=${await ticket(i)}`)).status).toBe(
        200,
      ),
    );
  });

  it("Import: Abbruch bei hängendem Body räumt auf, Folgeimport 201", async () => {
    const s = await instance();
    await s.add({ title: "Alpha" });
    const tar = await s.archive();
    const t = await instance();
    const ctl = new AbortController();
    const { body, started } = hanging(tar.subarray(0, 2000));
    const running = post(t, body, ctl.signal);
    await started;
    expect((await post(t, tar)).status).toBe(429);
    ctl.abort();
    await running.catch(() => undefined);
    expect(t.db.select().from(media).all()).toHaveLength(0);
    expect(t.importTmp()).toEqual([]);
    expect(t.uploads()).toEqual([]);
    expect((await post(t, tar)).status).toBe(201);
  });

  it("Import: die Sperre läuft nach LOCK_MAX_MS von selbst ab", async () => {
    const s = await instance();
    await s.add({ title: "Alpha" });
    const tar = await s.archive();
    const t = await instance();
    const { body, started } = hanging(tar.subarray(0, 2000));
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const running = post(t, body);
      await started;
      expect((await post(t, tar)).status).toBe(429);
      vi.setSystemTime(Date.now() + LOCK_MAX_MS + 1000);
      expect((await post(t, tar)).status).toBe(201);
      void running.catch(() => undefined);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Import", () => {
  const post = (
    i: Inst,
    body: Buffer | ReadableStream,
    o: Parameters<Inst["send"]>[2] = {},
    q = "",
  ) => i.send("POST", `/api/import${q}`, { body: body as BodyInit, ...o });
  const noTrace = (i: Inst) => {
    expect(i.db.select().from(media).all()).toHaveLength(0);
    expect(i.uploads()).toEqual([]);
    expect(i.importTmp()).toEqual([]);
  };

  /** Quelle mit Ein-Instanz-Daten: zwei Medien, Tags, Sammlung, Einstellungen. */
  async function source() {
    const s = await instance();
    const a = await s.add({
      title: "Alpha",
      description: "A!",
      tags: ["reise"],
      content: "ALPHA-BYTES",
    });
    const b = await s.add({
      title: "Beta",
      visibility: "password",
      passwordHash: "x",
      season: 2,
      episode: 5,
      explicit: true,
      type: "podcast",
    });
    const col = randomUUID();
    const at = new Date();
    s.db
      .insert(collection)
      .values({
        id: col,
        ownerId: s.ownerId,
        publicId: publicId(),
        title: "Serie",
        description: "d",
        visibility: "public",
        createdAt: at,
        updatedAt: at,
      })
      .run();
    s.db
      .insert(collectionItem)
      .values([
        { collectionId: col, mediaId: b, ownerId: s.ownerId, position: 0 },
        { collectionId: col, mediaId: a, ownerId: s.ownerId, position: 1 },
      ])
      .run();
    s.db
      .insert(instanceProfile)
      .values({
        id: 1,
        ownerId: s.ownerId,
        title: "Meine Show",
        language: "en",
        embedPolicy: "list",
        embedOrigins: '["https://a.example"]',
        theme: "warm",
        statsEnabled: false,
        updatedAt: at,
      })
      .run();
    return s;
  }

  it("ohne Session 401; ohne Re-Auth 403, bevor der Body gelesen wird", async () => {
    const i = await instance();
    let pulled = false;
    const body = new ReadableStream(
      {
        pull() {
          pulled = true;
        },
      },
      { highWaterMark: 0 },
    );
    expect((await post(i, body, { cookie: "session=x" })).status).toBe(401);
    const res = await post(i, body, { reauth: false });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "reauth" });
    expect(pulled).toBe(false);
  });

  it("Rundlauf: Medien, Tags, Reihenfolge, publicId, Jobs; Einstellungen nur mit Häkchen", async () => {
    const s = await source();
    const tar = await s.archive();
    const sm = s.db.select().from(media).all();

    const plain = await instance();
    const res = await post(plain, tar);
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      media: 2,
      collections: 1,
      settingsApplied: false,
      renamed: 0,
    });
    const rows = plain.db.select().from(media).all();
    expect(rows.map((m) => m.publicId).sort()).toEqual(sm.map((m) => m.publicId).sort());
    expect(rows.every((m) => m.status === "processing")).toBe(true);
    expect(rows.find((m) => m.title === "Beta")).toMatchObject({
      visibility: "private",
      season: 2,
      episode: 5,
      explicit: true,
    });
    expect(rows.find((m) => m.title === "Alpha")!.id).not.toBe(
      sm.find((m) => m.title === "Alpha")!.id,
    );
    expect(plain.db.select().from(job).all()).toHaveLength(2);
    expect(
      plain.db
        .select()
        .from(mediaTag)
        .all()
        .map((t) => t.tag),
    ).toEqual(["reise"]);
    expect(plain.db.select().from(instanceProfile).all()).toHaveLength(0);
    const c = plain.db
      .select()
      .from(collectionItem)
      .all()
      .sort((x, y) => x.position - y.position);
    expect(c.map((x) => rows.find((m) => m.id === x.mediaId)!.title)).toEqual(["Beta", "Alpha"]);
    expect(plain.uploads().sort()).toEqual(rows.map((m) => m.id).sort());
    expect(plain.importTmp()).toEqual([]);

    const withSettings = await instance();
    expect(await (await post(withSettings, tar, {}, "?settings=1")).json()).toMatchObject({
      settingsApplied: true,
    });
    expect(withSettings.db.select().from(instanceProfile).get()).toMatchObject({
      title: "Meine Show",
      language: "en",
      embedPolicy: "list",
      theme: "warm",
      statsEnabled: false,
    });
  });

  it("Kurzbeiträge: Rundlauf inkl. Kollision, Einstellungen nur mit Häkchen, altes Archiv ohne notes", async () => {
    const s = await instance();
    const at = new Date("2026-03-01T10:00:00Z");
    const mk = (body: string, visibility: "public" | "unlisted" | "private", pid = publicId()) => {
      s.db
        .insert(note)
        .values({
          id: randomUUID(),
          ownerId: s.ownerId,
          publicId: pid,
          body,
          visibility,
          createdAt: at,
          updatedAt: at,
        })
        .run();
      return pid;
    };
    const first = mk("Grüße 😀\nzwei", "public");
    mk("heimlich", "private");
    s.db.update(note).set({ createdVia: "ai" }).where(eq(note.body, "heimlich")).run();
    s.db
      .insert(instanceProfile)
      .values({
        id: 1,
        ownerId: s.ownerId,
        title: "T",
        notesEnabled: true,
        autoplay: false,
        updatedAt: at,
      })
      .run();
    const tar = await s.archive();
    expect(tar.toString("utf8")).not.toContain("original.mp4"); // Notizen erzeugen keinen TAR-Eintrag

    const plain = await instance();
    const res = await post(plain, tar);
    expect(await res.json()).toMatchObject({ notes: 2, renamed: 0, settingsApplied: false });
    const rows = plain.db.select().from(note).all();
    expect(rows.find((n) => n.publicId === first)).toMatchObject({
      body: "Grüße 😀\nzwei",
      visibility: "public",
      ownerId: plain.ownerId,
    });
    expect(rows.find((n) => n.body === "heimlich")).toMatchObject({
      visibility: "private",
      createdVia: "ai",
    });
    expect(rows.find((n) => n.publicId === first)!.createdVia).toBe("user");
    expect(rows[0]!.createdAt.getTime()).toBe(at.getTime());
    expect(plain.db.select().from(instanceProfile).all()).toHaveLength(0);

    // Zweiter Import in dieselbe Instanz: publicId-Kollision wird neu gewürfelt, nichts geht verloren.
    const again = await post(plain, tar, {}, "?settings=1");
    expect(await again.json()).toMatchObject({ notes: 2, renamed: 2, settingsApplied: true });
    expect(plain.db.select().from(note).all()).toHaveLength(4);
    expect(
      new Set(
        plain.db
          .select()
          .from(note)
          .all()
          .map((n) => n.publicId),
      ).size,
    ).toBe(4);
    expect(plain.db.select().from(instanceProfile).get()).toMatchObject({
      notesEnabled: true,
      autoplay: false,
    });

    // Altes Archiv ohne notes und ohne die neuen Einstellungsfelder.
    const old = await instance();
    const ok = await post(old, await rawArchive(baseManifest()), {}, "?settings=1");
    expect(await ok.json()).toMatchObject({ notes: 0 });
    expect(old.db.select().from(note).all()).toHaveLength(0);

    // Ungültiger Text im Manifest: 400, nichts geschrieben.
    const note201 = {
      publicId: publicId(),
      body: "x".repeat(201),
      visibility: "public",
      createdAt: at.toISOString(),
    };
    const ctrl = { ...note201, body: "a\u0000b" };
    for (const n of [note201, ctrl]) {
      const bad = await instance();
      const r = await post(bad, await rawArchive(baseManifest({ notes: [n] } as never)));
      expect(r.status).toBe(400);
      expect(bad.db.select().from(note).all()).toHaveLength(0);
    }
  });

  it("Kurzbeiträge: createdAt wird auf 1970 bis jetzt geklemmt", async () => {
    const mkNote = (createdAt: string) => ({
      publicId: publicId(),
      body: "x",
      visibility: "public",
      createdAt,
    });
    const target = await instance();
    const r = await post(
      target,
      await rawArchive(
        baseManifest({
          notes: [mkNote("1900-01-01T00:00:00Z"), mkNote("9999-12-31T00:00:00Z")],
        } as never),
      ),
    );
    expect(r.status).toBe(201);
    const times = target.db
      .select()
      .from(note)
      .all()
      .map((n) => n.createdAt.getTime())
      .sort((a, b) => a - b);
    expect(times[0]).toBe(0);
    expect(times[1]).toBeLessThanOrEqual(Date.now());
    expect(times[1]).toBeGreaterThan(Date.now() - 60_000);
  });

  it("Einstellungen: Archiv ohne theme/statsEnabled bleibt importierbar (Standard), ungültiges Theme ist 400", async () => {
    const settings = {
      title: "Alt",
      description: "",
      language: "de",
      author: null,
      category: null,
      explicit: false,
      coverPublicId: null,
      embedPolicy: "any",
      embedOrigins: [],
    };
    const old = await instance();
    old.db
      .insert(instanceProfile)
      .values({
        id: 1,
        ownerId: old.ownerId,
        title: "x",
        theme: "kontrast",
        statsEnabled: false,
        updatedAt: new Date(),
      })
      .run();
    const res = await post(
      old,
      await rawArchive(baseManifest({ settings } as never)),
      {},
      "?settings=1",
    );
    expect(res.status).toBe(201);
    expect(old.db.select().from(instanceProfile).get()).toMatchObject({
      title: "Alt",
      theme: "standard",
      statsEnabled: true,
    });
    const bad = await instance();
    const res2 = await post(
      bad,
      await rawArchive(baseManifest({ settings: { ...settings, theme: "neon" } } as never)),
      {},
      "?settings=1",
    );
    expect(res2.status).toBe(400);
    expect(await res2.json()).toMatchObject({ error: "invalid", code: "manifest" });
    expect(bad.db.select().from(instanceProfile).all()).toHaveLength(0);
  });

  it("Profilkopf und Inhaltsarten: Rundlauf mit Bild; ohne Häkchen nichts; Import ersetzt altes Bild", async () => {
    const png = await sharp({
      create: { width: 600, height: 300, channels: 3, background: "#36c" },
    })
      .png()
      .toBuffer();
    const s = await instance();
    const json = (body: unknown) => ({ body: JSON.stringify(body) });
    expect((await s.send("POST", "/api/settings/avatar", { body: png })).status).toBe(200);
    expect((await s.send("POST", "/api/settings/podcast-cover", { body: png })).status).toBe(200);
    expect(
      (
        await s.send(
          "PATCH",
          "/api/settings/site",
          json({
            bio: "Hallo",
            links: [
              { url: "https://example.com/", label: "Web" },
              { url: "mailto:a@b.de" },
              ...[3, 4, 5].map((n) => ({ url: `https://example.com/${n}` })),
            ],
            reelsEnabled: false,
            podcastsEnabled: false,
            notesEnabled: true,
          }),
        )
      ).status,
    ).toBe(200);
    const tar = await s.archive();
    const manifest = await readManifest(tar);
    expect(manifest.settings).toMatchObject({ bio: "Hallo", reelsEnabled: false });
    expect(manifest.settings?.avatar?.length).toBeGreaterThan(100);
    expect(manifest.settings?.cover?.length).toBeGreaterThan(100);

    const plain = await instance();
    expect((await post(plain, tar)).status).toBe(201);
    expect(plain.db.select().from(instanceProfile).all()).toHaveLength(0);

    const t = await instance();
    await t.send("POST", "/api/settings/avatar", { body: png });
    await t.send("POST", "/api/settings/podcast-cover", { body: png });
    const oldKey = t.db.select().from(instanceProfile).get()!.avatarKey!;
    const oldCover = t.db.select().from(instanceProfile).get()!.coverKey!;
    expect((await post(t, tar, {}, "?settings=1")).status).toBe(201);
    const row = t.db.select().from(instanceProfile).get()!;
    expect(row).toMatchObject({
      bio: "Hallo",
      reelsEnabled: false,
      podcastsEnabled: false,
      imagesEnabled: true,
      notesEnabled: true,
    });
    expect(JSON.parse(row.profileLinks)).toEqual([
      { url: "https://example.com/", label: "Web" },
      { url: "mailto:a@b.de", label: null },
      ...[3, 4, 5].map((n) => ({ url: `https://example.com/${n}`, label: null })),
    ]);
    expect(row.avatarKey).not.toBe(oldKey);
    expect(await t.storage.stat(oldKey)).toBeNull();
    const img = await sharp(await concat((await t.storage.get(row.avatarKey!))!.stream)).metadata();
    expect([img.width, img.height]).toEqual([512, 512]);
    expect(row.coverKey).not.toBe(oldCover);
    expect(await t.storage.stat(oldCover)).toBeNull();
    const cov = await sharp(await concat((await t.storage.get(row.coverKey!))!.stream)).metadata();
    expect([cov.format, cov.width, cov.height]).toEqual(["jpeg", 300, 300]);
    expect(row.coverPx).toBe(300);
  });

  it("Import mit Einstellungen lässt ein vorhandenes Cover stehen, wenn das Archiv keins hat", async () => {
    const png = await sharp({
      create: { width: 300, height: 300, channels: 3, background: "#36c" },
    })
      .png()
      .toBuffer();
    const s = await instance(); // Quelle ohne Cover
    await s.send("PATCH", "/api/settings/site", { body: JSON.stringify({ bio: "Neu" }) });
    const tar = await s.archive();
    expect((await readManifest(tar)).settings?.cover).toBeUndefined();
    const t = await instance();
    await t.send("POST", "/api/settings/podcast-cover", { body: png });
    const old = t.db.select().from(instanceProfile).get()!.coverKey!;
    expect((await post(t, tar, {}, "?settings=1")).status).toBe(201);
    const row = t.db.select().from(instanceProfile).get()!;
    expect(row.bio).toBe("Neu");
    expect(row.coverKey).toBe(old);
    expect(await t.storage.stat(old)).not.toBeNull();
  });

  it("Import mit Einstellungen: unlesbares Cover im Archiv lässt das vorhandene Cover und seine Datei stehen", async () => {
    const png = await sharp({
      create: { width: 300, height: 300, channels: 3, background: "#36c" },
    })
      .png()
      .toBuffer();
    const settings = {
      title: "Alt",
      description: "",
      language: "de",
      author: null,
      category: null,
      explicit: false,
      coverPublicId: null,
      embedPolicy: "any",
      embedOrigins: [],
      cover: Buffer.from("kein bild").toString("base64"),
    };
    const t = await instance();
    await t.send("POST", "/api/settings/podcast-cover", { body: png });
    const old = t.db.select().from(instanceProfile).get()!.coverKey!;
    const res = await post(
      t,
      await rawArchive(baseManifest({ settings } as never)),
      {},
      "?settings=1",
    );
    expect(res.status).toBe(201);
    expect(t.db.select().from(instanceProfile).get()!.coverKey).toBe(old);
    expect(await t.storage.stat(old)).not.toBeNull();
  });

  it("Export: Cover über dem Manifest-Limit wird ausgelassen, der Export gelingt", async () => {
    const png = await sharp({
      create: { width: 300, height: 300, channels: 3, background: "#36c" },
    })
      .png()
      .toBuffer();
    const s = await instance();
    await s.send("POST", "/api/settings/podcast-cover", { body: png });
    const key = s.db.select().from(instanceProfile).get()!.coverKey!;
    const huge = Buffer.alloc(Math.ceil(((MAX_COVER_B64 + 4) / 4) * 3));
    await s.storage.delete(key);
    await s.storage.put(key, Readable.from(huge), huge.length);
    expect((await readManifest(await s.archive())).settings?.cover).toBeUndefined();
  });

  it("Cover maximaler Größe (Rauschen): Export bleibt unter dem Cover-Limit des Manifests", async () => {
    const big = await sharp(randomFillSync(Buffer.alloc(2400 * 2400 * 3)), {
      raw: { width: 2400, height: 2400, channels: 3 },
    })
      .png({ compressionLevel: 0 })
      .toBuffer();
    const s = await instance();
    expect((await s.send("POST", "/api/settings/podcast-cover", { body: big })).status).toBe(200);
    const cover = s.db.select().from(instanceProfile).get()!;
    expect(cover.coverPx).toBe(2000);
    const m = await readManifest(await s.archive());
    expect(m.settings!.cover!.length).toBeLessThanOrEqual(4 * 1024 * 1024);
  });

  it("created_via reist mit (alte Archive ohne Feld laufen), Schlüssel stehen nie im Archiv", async () => {
    const s = await instance();
    s.db
      .insert(aiToken)
      .values({
        id: randomUUID(),
        ownerId: s.ownerId,
        name: "Agent",
        tokenHash: "f".repeat(64),
        last4: "abcd",
        scope: "draft",
        createdAt: new Date(),
      })
      .run();
    await s.add({ title: "Von KI", visibility: "private", createdVia: "ai" });
    const tar = await s.archive();
    expect(tar.includes("f".repeat(64))).toBe(false);
    expect((await readManifest(tar)).media[0]).toMatchObject({ createdVia: "ai" });
    const t = await instance();
    expect((await post(t, tar)).status).toBe(201);
    expect(t.db.select().from(media).get()).toMatchObject({
      createdVia: "ai",
      createdByTokenId: null,
    });
    const old = await instance();
    expect((await post(old, await rawArchive(baseManifest()))).status).toBe(201);
  });

  it("Eigenes Titelbild: Export nimmt es mit, Import legt poster/thumb an und der Worker lässt sie stehen", async () => {
    const png = await sharp({
      create: { width: 1280, height: 720, channels: 3, background: "#c33" },
    })
      .png()
      .toBuffer();
    const s = await instance();
    const withPoster = await s.add({ title: "Mit Bild" });
    const without = await s.add({ title: "Ohne Bild" });
    const image = await s.add({ title: "Foto", type: "image" });
    expect((await s.send("PUT", `/api/media/${withPoster}/poster`, { body: png })).status).toBe(
      200,
    );
    expect(image).toBeTruthy();
    const tar = await s.archive();
    const manifest = await readManifest(tar);
    const mine = manifest.media.find((x) => x.title === "Mit Bild")!;
    expect(mine).toMatchObject({ posterSource: "custom" });
    expect(Buffer.from(mine.poster!, "base64").subarray(0, 2).toString("hex")).toBe("ffd8"); // JPEG
    for (const t of ["Ohne Bild", "Foto"])
      expect(manifest.media.find((x) => x.title === t)).not.toHaveProperty("poster");
    expect(without).toBeTruthy();

    const t = await instance();
    expect((await post(t, tar)).status).toBe(201);
    const imported = t.db
      .select()
      .from(media)
      .all()
      .find((m) => m.title === "Mit Bild")!;
    expect(imported.posterSource).toBe("custom");
    const files = t.db.select().from(mediaFile).where(eq(mediaFile.mediaId, imported.id)).all();
    expect(files.map((f) => f.variant).sort()).toEqual(["poster", "thumb"]);
    for (const f of files) expect(await t.storage.stat(f.storageKey)).not.toBeNull();
    const poster = await sharp(
      await concat(
        (await t.storage.get(files.find((f) => f.variant === "poster")!.storageKey))!.stream,
      ),
    ).metadata();
    expect([poster.width, poster.height]).toEqual([1280, 720]);
    expect(
      t.db
        .select()
        .from(media)
        .all()
        .filter((m) => m.title !== "Mit Bild")
        .map((m) => m.posterSource),
    ).toEqual(["auto", "auto"]);
  });

  it("Titelbild im Archiv: kaputtes Bild und Bild bei Podcast werden still zu automatisch", async () => {
    const pid = publicId();
    const data = Buffer.from("x");
    const bad = (type: string, poster: string) => ({
      ...entry(pid, data),
      type,
      posterSource: "custom",
      poster,
    });
    for (const m of [
      bad("video", Buffer.from("kein bild").toString("base64")),
      bad("podcast", "AAAA"),
    ]) {
      const t = await instance();
      expect(
        (
          await post(
            t,
            await rawArchive(baseManifest({ media: [m] } as never), [
              [`media/${pid}/original.mp4`, data],
            ]),
          )
        ).status,
      ).toBe(201);
      expect(t.db.select().from(media).get()!.posterSource).toBe("auto");
      expect(t.db.select().from(mediaFile).all()).toEqual([]);
    }
  });

  it("Altes Archiv ohne Profilfelder: Standardwerte, vorhandenes Bild bleibt", async () => {
    const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#000" } })
      .png()
      .toBuffer();
    const i = await instance();
    await i.send("POST", "/api/settings/avatar", { body: png });
    await i.send("PATCH", "/api/settings/site", {
      body: JSON.stringify({ bio: "alt", imagesEnabled: false }),
    });
    const key = i.db.select().from(instanceProfile).get()!.avatarKey;
    const settings = {
      title: "Alt",
      description: "",
      language: "de",
      author: null,
      category: null,
      explicit: false,
      coverPublicId: null,
      embedPolicy: "any",
      embedOrigins: [],
    };
    const res = await post(
      i,
      await rawArchive(baseManifest({ settings } as never)),
      {},
      "?settings=1",
    );
    expect(res.status).toBe(201);
    expect(i.db.select().from(instanceProfile).get()).toMatchObject({
      title: "Alt",
      bio: "",
      profileLinks: "[]",
      imagesEnabled: true,
      reelsEnabled: true,
      avatarKey: key,
    });
  });

  it("Profilkopf im Archiv ungültig (javascript:-Link, Bio über 300, alle Arten aus): 400, nichts geschrieben; kaputtes Bild: Import läuft ohne Bild", async () => {
    const settings = {
      title: "T",
      description: "",
      language: "de",
      author: null,
      category: null,
      explicit: false,
      coverPublicId: null,
      embedPolicy: "any",
      embedOrigins: [],
    };
    for (const extra of [
      { links: [{ url: "javascript:alert(1)", label: null }] },
      {
        links: [1, 2, 3, 4, 5, 6].map((n) => ({ url: `https://a${n}.de`, label: null })),
      },
      { bio: "x".repeat(301) },
      {
        imagesEnabled: false,
        reelsEnabled: false,
        videosEnabled: false,
        podcastsEnabled: false,
        notesEnabled: false,
      },
    ]) {
      const bad = await instance();
      const res = await post(
        bad,
        await rawArchive(baseManifest({ settings: { ...settings, ...extra } } as never)),
        {},
        "?settings=1",
      );
      expect(res.status, JSON.stringify(extra)).toBe(400);
      expect(bad.db.select().from(instanceProfile).all()).toHaveLength(0);
    }
    const ok = await instance();
    const res = await post(
      ok,
      await rawArchive(
        baseManifest({
          settings: { ...settings, avatar: Buffer.from("kein bild").toString("base64") },
        } as never),
      ),
      {},
      "?settings=1",
    );
    expect(res.status).toBe(201);
    expect(ok.db.select().from(instanceProfile).get()!.avatarKey).toBeNull();
  });

  it("zweiter Import derselben Datei: Duplikate mit neuen publicIds, Sammlung zeigt auf die neuen Medien", async () => {
    const s = await source();
    const tar = await s.archive();
    const t = await instance();
    await post(t, tar);
    const res = await post(t, tar);
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ renamed: 3 }); // 2 Medien + 1 Sammlung
    const rows = t.db.select().from(media).all();
    expect(rows).toHaveLength(4);
    expect(new Set(rows.map((m) => m.publicId)).size).toBe(4);
    const cols = t.db.select().from(collection).all();
    expect(cols).toHaveLength(2);
    const second = cols.find(
      (c) =>
        !s.db
          .select()
          .from(collection)
          .all()
          .some((x) => x.publicId === c.publicId),
    )!;
    const items = t.db
      .select()
      .from(collectionItem)
      .where(eq(collectionItem.collectionId, second.id))
      .all();
    expect(items).toHaveLength(2);
    for (const it of items) expect(rows.some((m) => m.id === it.mediaId)).toBe(true);
  });

  it("Zip-Slip, absolute Pfade, Backslash: 400, nichts auf der Platte, nichts in der DB", async () => {
    const s = await source();
    const tar = await s.archive();
    for (const name of ["../evil.mp4", "/etc/passwd", "media/..\\..\\x", "media/../../x"]) {
      const t = await instance();
      const res = await post(t, renameFirstMedia(tar, name));
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({ error: "invalid", code: "path" });
      noTrace(t);
    }
  });

  it("Eintrag nicht im Manifest, falsche SHA-256, falsche Größe, abgeschnitten: 400 und aufgeräumt", async () => {
    const data = Buffer.from("echte-daten");
    const pid = publicId();
    const cases: [string, Buffer][] = [
      [
        "manifest",
        await rawArchive(baseManifest({ media: [] }), [[`media/${pid}/original.mp4`, data]]),
      ],
      [
        "checksum",
        await rawArchive(
          baseManifest({
            media: [entry(pid, data, data.length, sha(Buffer.from("anders")))] as never,
          }),
          [[`media/${pid}/original.mp4`, data]],
        ),
      ],
      [
        "limit",
        await rawArchive(baseManifest({ media: [entry(pid, data, data.length + 1)] as never }), [
          [`media/${pid}/original.mp4`, data],
        ]),
      ],
    ];
    for (const [, tar] of cases) {
      const t = await instance();
      expect((await post(t, tar)).status).toBeGreaterThanOrEqual(400);
      noTrace(t);
    }
    const t = await instance();
    const ok = await rawArchive(baseManifest({ media: [entry(pid, data)] as never }), [
      [`media/${pid}/original.mp4`, data],
    ]);
    const cut = await post(t, ok.subarray(0, ok.length - 1200));
    expect(cut.status).toBe(400);
    expect(await cut.json()).toMatchObject({ code: "truncated" });
    noTrace(t);
  });

  it("unbekannte Version 422, kein HySocial-Archiv 400", async () => {
    const t = await instance();
    expect((await post(t, await rawArchive({ ...baseManifest(), version: 2 }))).status).toBe(422);
    expect((await post(t, await rawArchive({ foo: 1 }))).status).toBe(400);
    expect((await post(t, Buffer.from("das ist kein tar"))).status).toBe(400);
    noTrace(t);
  });

  it("Datei über MAX_UPLOAD_MB und Gesamtgröße über MAX_IMPORT_MB: 413", async () => {
    const t = await instance({ MAX_IMPORT_MB: 1, MAX_UPLOAD_MB: 1 });
    const [p1, p2] = [publicId(), publicId()];
    const big = baseManifest({ media: [entry(p1, Buffer.alloc(0), 2 * MB)] as never });
    expect((await post(t, await rawArchive(big))).status).toBe(413);
    const sum = baseManifest({
      media: [entry(p1, Buffer.alloc(0), 700_000), entry(p2, Buffer.alloc(0), 700_000)] as never,
    });
    expect((await post(t, await rawArchive(sum))).status).toBe(413);
    const res = await post(t, Buffer.alloc(10), { body: undefined }, "");
    expect(res.status).toBe(400);
    noTrace(t);
  });

  it("Content-Length weit über dem Limit: 413 ohne zu lesen", async () => {
    const t = await instance({ MAX_IMPORT_MB: 1 });
    const res = await t.app.request(
      "/api/import",
      {
        method: "POST",
        headers: {
          origin: ORIGIN,
          cookie: t.cookie,
          "x-csrf-token": t.csrf,
          "x-reauth-password": OWNER.password,
          "content-length": String(1024 * MB),
        },
        body: "x",
      },
      socket,
    );
    expect(res.status).toBe(413);
  });

  it("fremde Felder wie password_hash im Manifest werden ignoriert", async () => {
    const data = Buffer.from("daten");
    const pid = publicId();
    const m = baseManifest({
      media: [{ ...entry(pid, data), password_hash: "HASH", visibility: "public" }] as never,
    });
    (m as Record<string, unknown>).owner = { email: "x@y.z", password_hash: "HASH" };
    const t = await instance();
    const res = await post(t, await rawArchive(m, [[`media/${pid}/original.mp4`, data]]));
    expect(res.status).toBe(201);
    expect(t.db.select().from(media).get()!.passwordHash).toBeNull();
  });

  it("abgebrochener Body: Fehler, alles zurückgerollt; zweiter Import parallel: 429", async () => {
    const s = await source();
    const tar = await s.archive();
    const t = await instance();
    let fail!: (e: Error) => void;
    let reading!: () => void;
    const started = new Promise<void>((r) => (reading = r));
    // pull() läuft erst, wenn der Import das erste Stück abgeholt hat, also die Sperre hält.
    const body = new ReadableStream<Uint8Array>({
      start(ctrl) {
        ctrl.enqueue(tar.subarray(0, 2000));
        fail = (e) => ctrl.error(e);
      },
      pull: () => {
        reading();
        return new Promise<void>(() => undefined);
      },
    });
    const running = post(t, body);
    await started;
    expect((await post(t, tar)).status).toBe(429);
    fail(new Error("verbindung weg"));
    expect((await running).status).toBe(500);
    noTrace(t);
    expect((await post(t, tar)).status).toBe(201); // Sperre ist wieder frei
  });
});
