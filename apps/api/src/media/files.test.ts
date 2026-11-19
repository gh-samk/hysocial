import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { owner, media, mediaFile } from "@hysocial/db";
import { localStorage, storageKey, type Storage } from "@hysocial/storage";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { createOwner, env, setup } from "../test-helpers.ts";
import { parseRange } from "./files.ts";
import { publicId } from "./domain.ts";
import { signFile } from "./signing.ts";

const BODY = "0123456789";

async function fixture(
  over: Partial<typeof media.$inferInsert> = {},
  storageOverride?: (s: Storage) => Storage,
) {
  const t = setup();
  const o = await createOwner(t);
  const ownerId = t.db.select().from(owner).get()!.id;
  const local = localStorage(mkdtempSync(join(tmpdir(), "hy-files-")));
  const storage = storageOverride ? storageOverride(local) : local;
  const app = createApp(env, t.db, { storage });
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
      visibility: "public",
      status: "ready",
      createdAt: now,
      updatedAt: now,
      ...over,
    })
    .run();
  for (const variant of ["web", "original"] as const) {
    const key = storageKey(id, variant, "mp4");
    await local.put(key, Readable.from([BODY]), BODY.length);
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
  const get = (path: string, init: RequestInit = {}, cookie?: string) =>
    app.request(path, { ...init, headers: { ...(cookie ? { cookie } : {}), ...init.headers } });
  return { ...t, app, pid, get, cookie: o.cookie };
}

describe("parseRange", () => {
  it("Formen und Grenzen", () => {
    expect(parseRange("bytes=2-4", 10)).toEqual({ start: 2, end: 4 });
    expect(parseRange("bytes=2-", 10)).toEqual({ start: 2, end: 9 });
    expect(parseRange("bytes=-3", 10)).toEqual({ start: 7, end: 9 });
    expect(parseRange("bytes=5-99", 10)).toEqual({ start: 5, end: 9 });
    expect(parseRange("bytes=10-", 10)).toBe("unsatisfiable");
    expect(parseRange("bytes=5-2", 10)).toBe("unsatisfiable");
    expect(parseRange("bytes=0-1,3-4", 10)).toBeNull();
    expect(parseRange("quatsch", 10)).toBeNull();
    expect(parseRange(undefined, 10)).toBeNull();
  });
});

describe("GET /api/files/:mediaId/:variant", () => {
  it("public ohne Login: 200, öffentlich cachebar, nosniff", async () => {
    const f = await fixture();
    const res = await f.get(`/api/files/${f.pid}/web`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(BODY);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    expect(res.headers.get("x-robots-tag")).toBeNull();
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox");
  });

  it("Zugriff über Sitzung (auch public, auch Original): private, no-store", async () => {
    const f = await fixture();
    for (const variant of ["web", "original"])
      expect(
        (await f.get(`/api/files/${f.pid}/${variant}`, {}, f.cookie)).headers.get("cache-control"),
        variant,
      ).toBe("private, no-store");
  });

  it("password: Link nach Passwortwechsel ungültig (Hash in der Signatur)", async () => {
    const f = await fixture({ visibility: "password", passwordHash: "hash-alt" });
    const q = new URLSearchParams(
      signFile(env, f.pid, "web", Date.now(), undefined, "hash-alt"),
    ).toString();
    expect((await f.get(`/api/files/${f.pid}/web?${q}`)).status).toBe(200);
    f.db.update(media).set({ passwordHash: "hash-neu" }).run();
    expect((await f.get(`/api/files/${f.pid}/web?${q}`)).status).toBe(404);
  });

  it("unlisted: 200 mit noindex und no-store", async () => {
    const f = await fixture({ visibility: "unlisted" });
    const res = await f.get(`/api/files/${f.pid}/web`);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("password: ohne Signatur 404, mit gültiger 200, abgelaufen/fremde Variante 404", async () => {
    const f = await fixture({ visibility: "password", passwordHash: "h" });
    expect((await f.get(`/api/files/${f.pid}/web`)).status).toBe(404);
    const q = (variant: string, now = Date.now()) =>
      new URLSearchParams(signFile(env, f.pid, variant, now, undefined, "h")).toString();
    expect((await f.get(`/api/files/${f.pid}/web?${q("web")}`)).status).toBe(200);
    expect((await f.get(`/api/files/${f.pid}/original?${q("web")}`)).status).toBe(404);
    expect(
      (await f.get(`/api/files/${f.pid}/web?${q("web", Date.now() - 3 * 3600_000)}`)).status,
    ).toBe(404);
  });

  it("private: fremd 404 (auch mit Signatur), Besitzer 200", async () => {
    const f = await fixture({ visibility: "private" });
    expect((await f.get(`/api/files/${f.pid}/web`)).status).toBe(404);
    const q = new URLSearchParams(signFile(env, f.pid, "web", Date.now())).toString();
    expect((await f.get(`/api/files/${f.pid}/web?${q}`)).status).toBe(404);
    const res = await f.get(`/api/files/${f.pid}/web`, {}, f.cookie);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("original: nur Besitzer 200, alle anderen 404 (public, unlisted, password mit Signatur)", async () => {
    for (const visibility of ["public", "unlisted", "password", "private"] as const) {
      const f = await fixture({ visibility });
      const q = new URLSearchParams(signFile(env, f.pid, "original", Date.now())).toString();
      expect((await f.get(`/api/files/${f.pid}/original`)).status, visibility).toBe(404);
      expect((await f.get(`/api/files/${f.pid}/original?${q}`)).status, visibility).toBe(404);
      expect((await f.get(`/api/files/${f.pid}/original`, {}, f.cookie)).status).toBe(200);
    }
  });

  it("nicht fertig (processing): fremd 404, Besitzer 200", async () => {
    const f = await fixture({ status: "processing" });
    expect((await f.get(`/api/files/${f.pid}/web`)).status).toBe(404);
    expect((await f.get(`/api/files/${f.pid}/web`, {}, f.cookie)).status).toBe(200);
  });

  it("404 bei Pfad-Traversal, interner UUID, unbekannter ID/Variante, fehlender Variante", async () => {
    const f = await fixture();
    const uuid = f.db.select().from(media).get()!.id;
    for (const path of [
      "/api/files/..%2F..%2Fetc/web",
      `/api/files/${f.pid}/..%2Fweb`,
      `/api/files/${uuid}/web`,
      `/api/files/${publicId()}/web`,
      `/api/files/${f.pid}/nope`,
      `/api/files/${f.pid}/poster`,
      `/api/files/${f.pid}/web/extra`,
    ])
      expect((await f.get(path)).status, path).toBe(404);
  });

  it("Range: 206, 416, HEAD ohne Body", async () => {
    const f = await fixture();
    const part = await f.get(`/api/files/${f.pid}/web`, { headers: { range: "bytes=2-4" } });
    expect(part.status).toBe(206);
    expect(await part.text()).toBe("234");
    expect(part.headers.get("content-range")).toBe("bytes 2-4/10");
    expect(part.headers.get("content-length")).toBe("3");
    const bad = await f.get(`/api/files/${f.pid}/web`, { headers: { range: "bytes=50-" } });
    expect(bad.status).toBe(416);
    expect(bad.headers.get("content-range")).toBe("bytes */10");
    const head = await f.get(`/api/files/${f.pid}/web`, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.headers.get("content-length")).toBe("10");
    expect(await head.text()).toBe("");
  });

  it("S3-Adapter: 302 auf kurzlebige URL, nie cachebar", async () => {
    const f = await fixture({}, (s) => ({
      ...s,
      presignGet: async (k, sec, type) => `https://s3.test/${k}?e=${sec}&t=${type}`,
    }));
    const res = await f.get(`/api/files/${f.pid}/web`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toMatch(
      /^https:\/\/s3\.test\/media\/.+\/web\.mp4\?e=60&t=video\/mp4$/,
    );
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const hidden = await fixture({ visibility: "private" }, (s) => ({
      ...s,
      presignGet: async () => "https://s3.test/x",
    }));
    expect((await hidden.get(`/api/files/${hidden.pid}/web`)).status).toBe(404);
  });
});
