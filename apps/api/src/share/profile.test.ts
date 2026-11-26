import { eq } from "drizzle-orm";
import { instanceProfile, media, mediaFile, owner } from "@hysocial/db";
import { storageKey } from "@hysocial/storage";
import { describe, expect, it } from "vitest";
import { fixture } from "../media/test-fixture.ts";
import { ORIGIN } from "../test-helpers.ts";

const put = (f: Awaited<ReturnType<typeof fixture>>, body: unknown) =>
  f.req("PUT", "/api/settings/site", body, true);
const patch = (f: Awaited<ReturnType<typeof fixture>>, body: unknown) =>
  f.req("PATCH", "/api/settings/site", body, true);
const site = async (f: Awaited<ReturnType<typeof fixture>>) =>
  (await (await f.req("GET", "/api/public/site")).json()) as Record<string, unknown>;

describe("Instanzprofil", () => {
  it("Admin-Routen ohne Session 401, ohne CSRF 403", async () => {
    const f = await fixture();
    expect((await f.req("GET", "/api/settings/site")).status).toBe(401);
    expect((await f.req("PUT", "/api/settings/site", { title: "x" })).status).toBe(401);
    const res = await f.app.request("/api/settings/site", {
      method: "PUT",
      headers: { "content-type": "application/json", origin: ORIGIN, cookie: f.cookie },
      body: JSON.stringify({ title: "x" }),
    });
    expect(res.status).toBe(403);
  });

  it("Standardwerte: Titel = Besitzername, Einbetten überall, ohne E-Mail", async () => {
    const f = await fixture();
    const own = (await (
      await f.req("GET", "/api/settings/site", undefined, true)
    ).json()) as Record<string, unknown>;
    expect(own).toMatchObject({
      title: "Sam",
      embedPolicy: "any",
      embedOrigins: [],
      language: "de",
    });
    const pub = await site(f);
    expect(Object.keys(pub).sort()).toEqual(
      [
        "author",
        "autoplay",
        "avatarUrl",
        "bio",
        "category",
        "coverUrl",
        "description",
        "embedOrigins",
        "embedPolicy",
        "explicit",
        "imagesEnabled",
        "language",
        "links",
        "notesEnabled",
        "podcastsEnabled",
        "reelsEnabled",
        "theme",
        "title",
        "videosEnabled",
      ].sort(),
    );
    expect(JSON.stringify(pub)).not.toMatch(/sam@example|owner|email/i);
  });

  it("speichert dauerhaft und normalisiert Ursprünge", async () => {
    const f = await fixture();
    const res = await put(f, {
      title: " Meine Show ",
      description: "Text",
      language: "en",
      author: "  ",
      category: "Technology",
      explicit: true,
      embedPolicy: "list",
      embedOrigins: ["https://Example.com", "https://example.com", "https://*.b.org"],
    });
    expect(res.status).toBe(200);
    expect(await site(f)).toMatchObject({
      title: "Meine Show",
      language: "en",
      author: null,
      category: "Technology",
      explicit: true,
      embedPolicy: "list",
      embedOrigins: ["https://example.com", "https://*.b.org"],
    });
    expect(f.db.select().from(instanceProfile).all()).toHaveLength(1);
    await put(f, { title: "Nochmal" }); // zweites Speichern ersetzt, keine zweite Zeile
    expect(f.db.select().from(instanceProfile).all()).toHaveLength(1);
    expect(await site(f)).toMatchObject({ title: "Nochmal", embedPolicy: "any", embedOrigins: [] });
  });

  it("PATCH ändert nur gesendete Felder, Theme und Zähler erscheinen (Theme öffentlich)", async () => {
    const f = await fixture();
    await put(f, { title: "Show", description: "Text", embedPolicy: "off" });
    const res = await patch(f, { theme: "warm", statsEnabled: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      title: "Show",
      description: "Text",
      embedPolicy: "off",
      theme: "warm",
      statsEnabled: false,
    });
    expect((await patch(f, { title: " Neu ", language: "en" })).status).toBe(200);
    expect(await site(f)).toMatchObject({ title: "Neu", language: "en", theme: "warm" });
    expect(f.db.select().from(instanceProfile).get()).toMatchObject({
      theme: "warm",
      statsEnabled: false,
      embedPolicy: "off",
    });
    expect(JSON.stringify(await site(f))).not.toContain("statsEnabled");
    // PUT lässt Theme und Zähler-Schalter unberührt
    await put(f, { title: "Nochmal" });
    expect(f.db.select().from(instanceProfile).get()).toMatchObject({
      theme: "warm",
      statsEnabled: false,
    });
  });

  it("PATCH ohne gespeicherte Zeile: Titel = Besitzername, Standardwerte bleiben", async () => {
    const f = await fixture();
    expect((await patch(f, { theme: "kontrast" })).status).toBe(200);
    expect(await site(f)).toMatchObject({ title: "Sam", theme: "kontrast", embedPolicy: "any" });
  });

  it("PATCH: ungültiges Theme, leerer Titel, zu langer Titel, leerer Body, fremdes Feld: 400", async () => {
    const f = await fixture();
    const bad: unknown[] = [
      { theme: "neon" },
      { theme: 1 },
      { title: "  " },
      { title: "x".repeat(121) },
      { statsEnabled: "ja" },
      { language: "fr" },
      {},
      { description: "nicht hier" },
    ];
    for (const b of bad) expect((await patch(f, b)).status, JSON.stringify(b)).toBe(400);
    expect(f.db.select().from(instanceProfile).all()).toHaveLength(0);
  });

  it("PATCH braucht Session (401) und CSRF (403)", async () => {
    const f = await fixture();
    expect((await f.req("PATCH", "/api/settings/site", { theme: "warm" })).status).toBe(401);
    const res = await f.app.request("/api/settings/site", {
      method: "PATCH",
      headers: { "content-type": "application/json", origin: ORIGIN, cookie: f.cookie },
      body: JSON.stringify({ theme: "warm" }),
    });
    expect(res.status).toBe(403);
  });

  it("ungültige Eingaben: 400, nichts gespeichert", async () => {
    const f = await fixture();
    const bad: unknown[] = [
      { title: "" },
      { description: "ohne Titel" },
      { title: "x", language: "fr" },
      { title: "x", category: "Frei erfunden" },
      { title: "x", embedPolicy: "all" },
      { title: "x", embedPolicy: "list", embedOrigins: ["https://a.com; script-src *"] },
      { title: "x", embedPolicy: "list", embedOrigins: ["https://a.com\r\nSet-Cookie: a=b"] },
      { title: "x", embedPolicy: "list", embedOrigins: ["*"] },
      { title: "x", embedPolicy: "list", embedOrigins: "https://a.com" },
      { title: "x", unbekannt: 1 },
      { title: "x", coverMediaId: "nope" },
      { title: "x", coverMediaId: crypto.randomUUID() },
    ];
    for (const b of bad) expect((await put(f, b)).status, JSON.stringify(b)).toBe(400);
    expect(f.db.select().from(instanceProfile).all()).toHaveLength(0);
  });

  it("Cover nur aus eigenem Bild-Medium; öffentlich nur solange public + ready", async () => {
    const f = await fixture();
    const video = f.add({ type: "video", visibility: "public" });
    const other = crypto.randomUUID();
    f.db
      .insert(owner)
      .values({ id: other, name: "X", email: "x@example.com", createdAt: new Date() })
      .run();
    const foreign = f.add({ type: "image", ownerId: other, visibility: "public" });
    expect((await put(f, { title: "x", coverMediaId: video })).status).toBe(400);
    expect((await put(f, { title: "x", coverMediaId: foreign })).status).toBe(400);

    const img = f.add({ type: "image", visibility: "private" });
    expect((await put(f, { title: "x", coverMediaId: img })).status).toBe(200);
    expect((await site(f)).coverUrl).toBeNull(); // privat: kein Cover
    await f.patch(img, { visibility: "public" });
    const pid = f.db.select().from(media).where(eq(media.id, img)).get()!.publicId;
    expect((await site(f)).coverUrl).toBeNull(); // public, aber ohne JPEG-Variante "feed"
    f.db
      .insert(mediaFile)
      .values({
        id: crypto.randomUUID(),
        ownerId: f.ownerId,
        mediaId: img,
        variant: "feed",
        storageKey: storageKey(img, "feed", "jpg"),
        mime: "image/jpeg",
        sizeBytes: 1,
      })
      .run();
    expect((await site(f)).coverUrl).toBe(`${ORIGIN}/api/files/${pid}/feed`);
    await f.patch(img, { visibility: "private" });
    expect((await site(f)).coverUrl).toBeNull();
    await f.patch(img, { visibility: "public" });
    await f.req("DELETE", `/api/media/${img}`, undefined, true);
    expect((await site(f)).coverUrl).toBeNull();
    expect(f.db.select().from(instanceProfile).get()!.coverMediaId).toBeNull();
  });

  it("beschädigte Ursprungsliste in der DB: Richtlinie bleibt, Liste leer", async () => {
    const f = await fixture();
    await put(f, { title: "x", embedPolicy: "list", embedOrigins: ["https://a.com"] });
    f.db.$client.prepare("update instance_profile set embed_origins = '[\"a;b\"]'").run();
    expect(await site(f)).toMatchObject({ embedPolicy: "list", embedOrigins: [] });
    f.db.$client.prepare("update instance_profile set embed_origins = 'kaputt'").run();
    expect(await site(f)).toMatchObject({ embedOrigins: [] });
  });
});

describe("Podcast-Felder (PATCH /api/media/:id)", () => {
  it("Folge/Staffel nur ganze Zahlen 1–9999, null löscht, explicit boolesch", async () => {
    const f = await fixture();
    const id = f.add({ type: "podcast" });
    const res = await f.patch(id, { season: 1, episode: 3, explicit: true });
    expect(await res.json()).toMatchObject({ season: 1, episode: 3, explicit: true });
    for (const bad of [
      { episode: 0 },
      { episode: 10000 },
      { season: 1.5 },
      { season: "3" },
      { explicit: "ja" },
      { episode: -1 },
    ])
      expect((await f.patch(id, bad)).status, JSON.stringify(bad)).toBe(400);
    expect(f.db.select().from(media).where(eq(media.id, id)).get()).toMatchObject({
      season: 1,
      episode: 3,
    });
    await f.patch(id, { title: "ohne Folge im Body" }); // nicht genannt = unverändert
    expect(f.db.select().from(media).where(eq(media.id, id)).get()).toMatchObject({
      season: 1,
      episode: 3,
    });
    await f.patch(id, { season: null, episode: null });
    expect(f.db.select().from(media).where(eq(media.id, id)).get()).toMatchObject({
      season: null,
      episode: null,
    });
  });

  it("andere Typen lehnen Folge/Staffel/explicit ab", async () => {
    const f = await fixture();
    const id = f.add({ type: "video" });
    for (const body of [{ episode: 1 }, { season: 2 }, { explicit: true }])
      expect((await f.patch(id, body)).status).toBe(400);
    expect((await f.patch(id, { episode: null, explicit: false })).status).toBe(200);
  });
});
