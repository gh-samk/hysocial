import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { collection, collectionItem, mediaFile } from "@hysocial/db";
import { storageKey } from "@hysocial/storage";
import { fixture } from "../media/test-fixture.ts";
import { publicId } from "../media/domain.ts";
import { ORIGIN } from "../test-helpers.ts";
import { normalizeBio, normalizeLinks } from "./profile.ts";

type Body = { items: { publicId: string; itemCount: number }[] };
type F = Awaited<ReturnType<typeof fixture>>;
const patch = (f: F, body: unknown) => f.req("PATCH", "/api/settings/site", body, true);
const site = async (f: F) =>
  (await (await f.req("GET", "/api/public/site")).json()) as Record<string, unknown> & {
    bio: string;
    links: unknown;
    avatarUrl: unknown;
  };
const png = (w = 800, h = 400) =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#c33" } })
    .png()
    .toBuffer();
const upload = (f: F, body: Buffer | string, admin = true) =>
  f.app.request(
    "/api/settings/avatar",
    {
      method: "POST",
      headers: {
        origin: ORIGIN,
        "x-forwarded-for": "203.0.113.7",
        ...(admin ? { cookie: f.cookie, "x-csrf-token": f.csrf } : {}),
      },
      body: body as BodyInit,
    },
    { incoming: { socket: { remoteAddress: "10.0.0.2" } } },
  );

describe("Profil: Bio und Links", () => {
  it("Standard: leere Bio, keine Links, kein Bild, alle Inhaltsarten an (Tweets aus)", async () => {
    const f = await fixture();
    expect(await site(f)).toMatchObject({
      bio: "",
      links: [],
      avatarUrl: null,
      imagesEnabled: true,
      reelsEnabled: true,
      videosEnabled: true,
      podcastsEnabled: true,
      notesEnabled: false,
    });
  });

  it("Bio: NFC, getrimmt, leer erlaubt, 300 Zeichen (Codepunkte) ja, 301 nein, Steuerzeichen nein", async () => {
    const f = await fixture();
    expect((await patch(f, { bio: "  Café\r\nzwei  " })).status).toBe(200);
    expect((await site(f)).bio).toBe("Café\nzwei");
    expect((await patch(f, { bio: "" })).status).toBe(200);
    expect((await site(f)).bio).toBe("");
    expect((await patch(f, { bio: "😀".repeat(300) })).status).toBe(200);
    for (const bio of ["x".repeat(301), "a\u0007b", "a‮b", 5])
      expect((await patch(f, { bio })).status, String(bio)).toBe(400);
    expect((await site(f)).bio).toBe("😀".repeat(300));
  });

  it("Links: http, https und mailto mit Symbol-Art, Label optional und höchstens 40", async () => {
    const f = await fixture();
    const res = await patch(f, {
      links: [
        { url: "https://example.com/", label: " Meine Seite " },
        { url: "mailto:hallo@example.com" },
      ],
    });
    expect(res.status).toBe(200);
    expect((await site(f)).links).toEqual([
      { url: "https://example.com/", label: "Meine Seite", kind: "web" },
      { url: "mailto:hallo@example.com", label: null, kind: "mail" },
    ]);
    expect((await patch(f, { links: [] })).status).toBe(200);
    expect((await site(f)).links).toEqual([]);
  });

  it("Links: javascript:, data:, ftp:, Zugangsdaten, Leerzeichen, sechs Links, langes Label: 400, nichts gespeichert", async () => {
    const f = await fixture();
    const ok = { url: "https://example.com/" };
    for (const links of [
      [{ url: "javascript:alert(1)" }],
      [{ url: "JaVaScRiPt:alert(1)" }],
      [{ url: "data:text/html,x" }],
      [{ url: "ftp://example.com/" }],
      [{ url: "https://user:pw@example.com/" }],
      [{ url: "https://exa mple.com/" }],
      [{ url: "mailto:" }],
      [{ url: "kein link" }],
      [ok, ok, ok, ok, ok, ok],
      [{ ...ok, label: "x".repeat(41) }],
      [{ ...ok, extra: 1 }],
    ])
      expect((await patch(f, { links })).status, JSON.stringify(links)).toBe(400);
    expect((await site(f)).links).toEqual([]);
  });

  it("normalizeBio: Zeilenumbrüche und Emojis bleiben erhalten, Emojis zählen als ein Zeichen", () => {
    expect(normalizeBio("Hallo 🌿\n\nZeile 👩‍👩‍👧 drei")).toBe("Hallo 🌿\n\nZeile 👩‍👩‍👧 drei");
    expect(normalizeBio("🌿".repeat(300))).not.toBeNull();
    expect(normalizeBio("🌿".repeat(301))).toBeNull();
  });

  it("normalizeBio/normalizeLinks: Grenzen", () => {
    expect(normalizeBio("x".repeat(300))).toHaveLength(300);
    expect(normalizeBio("x".repeat(301))).toBeNull();
    expect(normalizeLinks([{ url: "https://a.de", label: "x".repeat(40) }])).not.toBeNull();
    expect(normalizeLinks([{ url: "http://[::1" }])).toBeNull();
  });
});

describe("Inhaltsarten schaltbar", () => {
  it("der letzte eingeschaltete Schalter lässt sich nicht ausschalten (400), Tweets zählen mit", async () => {
    const f = await fixture();
    expect(
      (await patch(f, { imagesEnabled: false, reelsEnabled: false, videosEnabled: false })).status,
    ).toBe(200);
    expect((await patch(f, { podcastsEnabled: false })).status).toBe(400);
    expect((await site(f)).podcastsEnabled).toBe(true);
    expect((await patch(f, { podcastsEnabled: false, notesEnabled: true })).status).toBe(200);
    expect((await patch(f, { notesEnabled: false })).status).toBe(400);
    expect(await site(f)).toMatchObject({ podcastsEnabled: false, notesEnabled: true });
    expect((await patch(f, { imagesEnabled: "ja" })).status).toBe(400);
  });

  it("abgeschaltete Art: Listen, Detail, Suche, Tags, Feed, Typ-Feed, Sammlung, oEmbed und Dateien wie nicht vorhanden; Verwaltung und Daten bleiben", async () => {
    const f = await fixture();
    const mk = async (type: "image" | "video") => {
      const id = f.add({ type, visibility: "public", title: "Treffer", publishedAt: new Date() });
      const pid = (await (await f.req("GET", `/api/media/${id}`, undefined, true)).json())
        .publicId as string;
      const key = storageKey(id, "thumb", "webp");
      await f.storage.put(key, Readable.from(["x"]), 1);
      f.db
        .insert(mediaFile)
        .values({
          id: randomUUID(),
          ownerId: f.ownerId,
          mediaId: id,
          variant: "thumb",
          storageKey: key,
          mime: "image/webp",
          sizeBytes: 1,
        })
        .run();
      await f.patch(id, { tags: ["reise"] });
      return { id, pid };
    };
    const img = await mk("image");
    const vid = await mk("video");
    const col = randomUUID();
    f.db
      .insert(collection)
      .values({
        id: col,
        ownerId: f.ownerId,
        publicId: publicId(),
        title: "S",
        visibility: "public",
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run();
    f.db
      .insert(collectionItem)
      .values([
        { collectionId: col, mediaId: img.id, ownerId: f.ownerId, position: 0 },
        { collectionId: col, mediaId: vid.id, ownerId: f.ownerId, position: 1 },
      ])
      .run();
    const get = async (path: string) => {
      const r = await f.req("GET", path);
      return { status: r.status, body: (await r.json().catch(() => ({ items: [] }))) as Body };
    };
    const ids = (b: Body) => (b.items as { publicId: string }[]).map((i) => i.publicId);
    const cpid = (await get("/api/public/collections")).body.items[0]!.publicId;
    const oembed = `/api/oembed?url=${encodeURIComponent(`${ORIGIN}/p/${vid.pid}`)}`;

    // vorher: beides sichtbar
    expect(ids((await get("/api/public/media")).body).sort()).toEqual([img.pid, vid.pid].sort());
    expect((await get(oembed)).status).toBe(200);
    expect((await f.req("GET", `/api/files/${vid.pid}/thumb`)).status).toBe(200);

    expect((await patch(f, { videosEnabled: false })).status).toBe(200);

    expect(ids((await get("/api/public/media")).body)).toEqual([img.pid]);
    expect(ids((await get("/api/public/media?type=video")).body)).toEqual([]);
    expect((await get(`/api/public/media/${vid.pid}`)).status).toBe(404);
    expect((await get(`/api/public/media/${img.pid}`)).status).toBe(200);
    expect(ids((await get("/api/public/search?q=Treffer")).body)).toEqual([img.pid]);
    expect(ids((await get("/api/public/tags/reise")).body)).toEqual([img.pid]);
    expect(ids((await get("/api/public/feed")).body)).toEqual([img.pid]);
    expect(ids((await get("/api/public/feed?types=video")).body)).toEqual([]);
    expect((await get("/api/public/feed-items?type=video")).status).toBe(404);
    expect(ids((await get("/api/public/feed-items")).body)).toEqual([]); // Bild ohne display-Variante fehlt im Join
    expect((await get(oembed)).status).toBe(404);
    expect((await f.req("GET", `/api/files/${vid.pid}/thumb`)).status).toBe(404);
    expect((await f.req("GET", `/api/files/${img.pid}/thumb`)).status).toBe(200);
    expect((await f.req("POST", `/api/media/${vid.pid}/unlock`, { password: "x" })).status).toBe(
      404,
    );
    const colRes = (await get("/api/public/collections")).body.items[0];
    expect(colRes?.itemCount).toBe(1);
    expect(ids((await get(`/api/public/collections/${cpid}`)).body)).toEqual([img.pid]);

    // Daten und Verwaltung bleiben; Inhaberin sieht die Datei noch; wieder an = wieder da
    expect(ids(await (await f.req("GET", "/api/media", undefined, true)).json())).toContain(
      vid.pid,
    );
    expect((await f.req("GET", `/api/files/${vid.pid}/thumb`, undefined, true)).status).toBe(200);
    await patch(f, { videosEnabled: true });
    expect((await get(`/api/public/media/${vid.pid}`)).status).toBe(200);
  });
});

describe("Profilbild", () => {
  it("Upload: quadratisch 512 px WebP, URL im Site-Objekt, öffentlich abrufbar, Wechsel räumt das alte Bild weg", async () => {
    const f = await fixture();
    const res = await upload(f, await png());
    expect(res.status).toBe(200);
    const url = ((await res.json()) as { avatarUrl: string }).avatarUrl;
    expect(url).toMatch(new RegExp(`^${ORIGIN}/api/public/avatar\\?v=[0-9a-f-]{36}$`));
    expect((await site(f)).avatarUrl).toBe(url);
    const img = await f.req("GET", "/api/public/avatar");
    expect(img.status).toBe(200);
    expect(img.headers.get("content-type")).toBe("image/webp");
    const meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 512, 512]);

    const first = f.db.$client.prepare("select avatar_key k from instance_profile").get() as {
      k: string;
    };
    await upload(f, await png(300, 900));
    const second = f.db.$client.prepare("select avatar_key k from instance_profile").get() as {
      k: string;
    };
    expect(second.k).not.toBe(first.k);
    expect(await f.storage.stat(first.k)).toBeNull();
    expect(await f.storage.stat(second.k)).not.toBeNull();
  });

  it("Löschen: zurück auf Initialen (avatarUrl null), Datei weg, öffentliche Route 404", async () => {
    const f = await fixture();
    await upload(f, await png());
    const key = (
      f.db.$client.prepare("select avatar_key k from instance_profile").get() as { k: string }
    ).k;
    const del = await f.req("DELETE", "/api/settings/avatar", undefined, true);
    expect(del.status).toBe(200);
    expect(((await del.json()) as { avatarUrl: unknown }).avatarUrl).toBeNull();
    expect(await f.storage.stat(key)).toBeNull();
    expect((await f.req("GET", "/api/public/avatar")).status).toBe(404);
    expect((await f.req("DELETE", "/api/settings/avatar", undefined, true)).status).toBe(200); // ohne Bild: ebenfalls ok
  });

  it("Fehler: ohne Session 401, ohne CSRF 403, kein Bild/SVG/leer 400, über 8 MB 413; Bild bleibt unverändert", async () => {
    const f = await fixture();
    expect((await upload(f, await png(), false)).status).toBe(401);
    const noCsrf = await f.app.request(
      "/api/settings/avatar",
      { method: "POST", headers: { origin: ORIGIN, cookie: f.cookie }, body: await png() },
      { incoming: { socket: { remoteAddress: "10.0.0.2" } } },
    );
    expect(noCsrf.status).toBe(403);
    expect((await upload(f, "kein bild")).status).toBe(400);
    expect((await upload(f, "")).status).toBe(400);
    expect(
      (await upload(f, '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')).status,
    ).toBe(400);
    expect((await upload(f, Buffer.alloc(8 * 1024 * 1024 + 1))).status).toBe(413);
    expect((await site(f)).avatarUrl).toBeNull();
    expect((await f.req("DELETE", "/api/settings/avatar")).status).toBe(401);
  });
});

describe("Podcast-Cover", () => {
  const coverUpload = (f: F, body: Buffer | string, admin = true) =>
    f.app.request(
      "/api/settings/podcast-cover",
      {
        method: "POST",
        headers: {
          origin: ORIGIN,
          ...(admin ? { cookie: f.cookie, "x-csrf-token": f.csrf } : {}),
        },
        body: body as BodyInit,
      },
      { incoming: { socket: { remoteAddress: "10.0.0.2" } } },
    );
  const key = (f: F) =>
    (
      f.db.$client.prepare("select cover_key k from instance_profile").get() as
        { k: string } | undefined
    )?.k ?? null;

  it("Upload: quadratisches JPEG, ohne media-Zeile, öffentlich abrufbar, Wechsel und Entfernen räumen auf", async () => {
    const f = await fixture();
    expect((await site(f)).coverUrl).toBeNull();
    const res = await coverUpload(f, await png(1600, 1000));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { coverUrl: string; coverPx: number };
    expect(body.coverUrl).toMatch(
      new RegExp(`^${ORIGIN}/api/public/podcast-cover\\.jpg\\?v=[0-9a-f-]{36}$`),
    );
    expect(body.coverPx).toBe(1000);
    expect((await site(f)).coverUrl).toBe(body.coverUrl);
    const img = await f.req("GET", "/api/public/podcast-cover.jpg");
    expect(img.headers.get("content-type")).toBe("image/jpeg");
    const meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 1000, 1000]);
    // kein Beitrag: keine media-Zeile, nicht in Verwaltung und öffentlichem Feed
    expect(f.db.$client.prepare("select count(*) n from media").get()).toEqual({ n: 0 });
    expect(
      ((await (await f.req("GET", "/api/media", undefined, true)).json()) as Body).items,
    ).toEqual([]);
    expect(((await (await f.req("GET", "/api/public/feed")).json()) as Body).items).toEqual([]);

    const first = key(f)!;
    await coverUpload(f, await png(300, 900));
    const second = key(f)!;
    expect(second).not.toBe(first);
    expect(await f.storage.stat(first)).toBeNull();
    expect(await f.storage.stat(second)).not.toBeNull();

    const del = await f.req("DELETE", "/api/settings/podcast-cover", undefined, true);
    expect(((await del.json()) as { coverUrl: unknown }).coverUrl).toBeNull();
    expect(await f.storage.stat(second)).toBeNull();
    expect((await f.req("GET", "/api/public/podcast-cover.jpg")).status).toBe(404);
    expect((await f.req("DELETE", "/api/settings/podcast-cover", undefined, true)).status).toBe(
      200,
    ); // ohne Cover: ebenfalls ok
  });

  it("PUT /settings/site lässt das Cover unberührt", async () => {
    const f = await fixture();
    await coverUpload(f, await png(500, 500));
    const before = key(f);
    expect((await f.req("PUT", "/api/settings/site", { title: "Neu" }, true)).status).toBe(200);
    expect(key(f)).toBe(before);
  });

  it("Fehler: ohne Session 401, ohne CSRF 403, kein Bild/SVG 400, über 20 MB 413; Cover bleibt unverändert", async () => {
    const f = await fixture();
    expect((await coverUpload(f, await png(), false)).status).toBe(401);
    const noCsrf = await f.app.request(
      "/api/settings/podcast-cover",
      { method: "POST", headers: { origin: ORIGIN, cookie: f.cookie }, body: await png() },
      { incoming: { socket: { remoteAddress: "10.0.0.2" } } },
    );
    expect(noCsrf.status).toBe(403);
    expect((await coverUpload(f, "kein bild")).status).toBe(400);
    expect(
      (await coverUpload(f, '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'))
        .status,
    ).toBe(400);
    expect((await coverUpload(f, Buffer.alloc(20 * 1024 * 1024 + 1))).status).toBe(413);
    expect(key(f)).toBeNull();
    expect((await f.req("DELETE", "/api/settings/podcast-cover")).status).toBe(401);
  });
});
