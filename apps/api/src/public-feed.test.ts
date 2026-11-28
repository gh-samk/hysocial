import sharp from "sharp";
import { mediaFile, mediaTag, note } from "@hysocial/db";
import { describe, expect, it } from "vitest";
import { fixture } from "./media/test-fixture.ts";
import { publicId } from "./media/domain.ts";
import { ORIGIN } from "./test-helpers.ts";

type Item = { kind: string; publicId: string; urls?: Record<string, string>; [k: string]: unknown };
type Feed = { items: Item[]; nextCursor: string | null };

async function setupFeed(notesEnabled = true) {
  const f = await fixture();
  if (notesEnabled) await f.req("PATCH", "/api/settings/site", { notesEnabled: true }, true);
  const addNote = (
    at: number,
    body = "gedanke",
    visibility: "public" | "unlisted" | "private" = "public",
    id = crypto.randomUUID(),
  ) => {
    const pid = publicId();
    f.db
      .insert(note)
      .values({
        id,
        ownerId: f.ownerId,
        publicId: pid,
        body,
        visibility,
        createdAt: new Date(at),
        updatedAt: new Date(at),
      })
      .run();
    return pid;
  };
  const addMedia = (
    at: number,
    variants: string[] = [],
    over: Parameters<typeof f.add>[0] = {},
  ) => {
    const id = f.add({ visibility: "public", createdAt: new Date(at), ...over });
    const pid = f.db.$client.prepare("select public_id p from media where id = ?").get(id) as {
      p: string;
    };
    for (const v of ["original", ...variants])
      f.db
        .insert(mediaFile)
        .values({
          id: crypto.randomUUID(),
          ownerId: f.ownerId,
          mediaId: id,
          variant: v as "web",
          storageKey: `geheim/${id}/${v}`,
          mime: "x/y",
          sizeBytes: 1,
        })
        .run();
    return pid.p;
  };
  const get = async (q = "") =>
    (await f.req("GET", `/api/public/feed${q}`)).json() as Promise<Feed>;
  return { ...f, addNote, addMedia, get };
}

describe("Gemischter Feed", () => {
  it("mischt Medien und Notizen, neueste zuerst, nur Sichtbares, kein Original/Storage-Key", async () => {
    const f = await setupFeed();
    const img = f.addMedia(1000, ["thumb", "display"]);
    const reel = f.addMedia(3000, ["poster", "web"], {
      type: "reel",
      width: 1080,
      height: 1920,
      durationMs: 9000,
    });
    const n = f.addNote(2000);
    f.addNote(2500, "unlisted", "unlisted");
    f.addNote(2600, "privat", "private");
    f.addMedia(2700, [], { visibility: "private" });
    f.addMedia(2800, [], { status: "processing" });
    f.addMedia(2900, [], { visibility: "unlisted" });
    const res = await f.req("GET", "/api/public/feed");
    const text = await res.text();
    expect(text).not.toMatch(/geheim|original|unlisted|privat/);
    const feed = JSON.parse(text) as Feed;
    expect(feed.items.map((i) => [i.kind, i.publicId])).toEqual([
      ["media", reel],
      ["note", n],
      ["media", img],
    ]);
    const [r, , i] = feed.items;
    expect(r).toMatchObject({ type: "reel", width: 1080, height: 1920, durationMs: 9000 });
    expect(Object.keys(r!.urls!).sort()).toEqual(["play", "poster"]);
    expect(r!.urls!.play).toBe(`https://hy.example.com/api/files/${reel}/web`);
    expect(Object.keys(i!.urls!).sort()).toEqual(["display", "thumb"]);
    expect(feed.nextCursor).toBeNull();
  });

  it("types filtert; ungültig 400; note nur mit Schalter", async () => {
    const f = await setupFeed();
    f.addMedia(1000, [], { type: "reel" });
    f.addMedia(2000, [], { type: "image" });
    f.addNote(3000);
    const kinds = async (q: string) =>
      (await f.get(q)).items.map((i) =>
        i.kind === "note" ? "note" : (i as unknown as { type: string }).type,
      );
    expect(await kinds("?types=note")).toEqual(["note"]);
    expect(await kinds("?types=reel,image")).toEqual(["image", "reel"]);
    expect(await kinds("?types=reel,note")).toEqual(["note", "reel"]);
    for (const bad of ["?types=", "?types=foo", "?types=reel,,note", "?cursor=kaputt"])
      expect((await f.req("GET", `/api/public/feed${bad}`)).status, bad).toBe(400);
    await f.req("PATCH", "/api/settings/site", { notesEnabled: false }, true);
    expect(await kinds("")).toEqual(["image", "reel"]);
    expect(await kinds("?types=note")).toEqual([]);
  });

  it("around: erste Seite ab dem Beitrag; unbekannt, privat oder verbotener Typ wie ohne", async () => {
    const f = await setupFeed();
    const ids = Array.from({ length: 30 }, (_, i) =>
      i % 2 ? f.addMedia(1000 + i) : f.addNote(1000 + i),
    ); // ids[29] ist am neuesten
    const hidden = f.addMedia(5000, [], { visibility: "private" });
    const page = async (q: string) => (await f.get(q)).items.map((i) => i.publicId);
    const all = await page("");
    expect(all).not.toContain(hidden);
    const from = await f.get(`?around=${ids[20]}`);
    expect(from.items[0]!.publicId).toBe(ids[20]);
    expect(from.items).toHaveLength(21);
    expect(from.nextCursor).toBeNull();
    const deep = await f.get(`?around=${ids[26]}`);
    expect(deep.items.map((i) => i.publicId)).toEqual(ids.slice(3, 27).reverse());
    expect(deep.nextCursor).not.toBeNull();
    for (const unknown of [
      `?around=${hidden}`,
      "?around=gibtesnicht",
      `?around=${ids[20]}&types=reel`,
    ])
      expect(await page(unknown), unknown).toEqual(
        unknown.includes("types") ? await page("?types=reel") : all,
      );
    expect((await f.req("GET", "/api/public/feed?around=a%20b")).status).toBe(400);
  });

  it("Cursor: stabil über Seiten bei gleichen Zeitstempeln, keine Duplikate, keine Lücken", async () => {
    const f = await setupFeed();
    const want: string[] = [];
    for (let i = 0; i < 40; i++)
      want.push(i % 2 ? f.addMedia(5000 + (i >> 2)) : f.addNote(5000 + (i >> 2)));
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const feed: Feed = await f.get(cursor ? `?cursor=${cursor}` : "");
      seen.push(...feed.items.map((i) => i.publicId));
      cursor = feed.nextCursor;
      pages++;
    } while (cursor && pages < 10);
    expect(pages).toBe(2);
    expect(seen).toHaveLength(40);
    expect(new Set(seen)).toEqual(new Set(want));
    // Reihenfolge entspricht (created_at, id) absteigend, quellenübergreifend
    const order = f.db.$client
      .prepare(
        "select public_id p from (select public_id, created_at, id from media union all select public_id, created_at, id from note) order by created_at desc, id desc",
      )
      .all() as { p: string }[];
    expect(seen).toEqual(order.map((o) => o.p));
  });
});

describe("Feed: Tags und Podcast-Cover", () => {
  it("liefert Tags je Medium, sortiert", async () => {
    const f = await setupFeed();
    const pid = f.addMedia(1000, ["poster", "web"], { type: "video" });
    const id = (
      f.db.$client.prepare("select id from media where public_id = ?").get(pid) as { id: string }
    ).id;
    for (const tag of ["zeta", "alpha"])
      f.db.insert(mediaTag).values({ mediaId: id, ownerId: f.ownerId, tag }).run();
    f.addMedia(900, [], { type: "image" });
    const [video, image] = (await f.get()).items;
    expect(video!.tags).toEqual(["alpha", "zeta"]);
    expect(image!.tags).toEqual([]);
  });

  it("Folge ohne eigenes Cover erbt das Podcast-Cover der Instanz, mit eigenem Cover bleibt es", async () => {
    const f = await setupFeed();
    const own = f.addMedia(3000, ["cover", "web"], { type: "podcast" });
    const bare = f.addMedia(2000, ["web"], { type: "podcast" });
    // ohne gesetztes Instanz-Cover: kein Cover, kein Fallback
    expect((await f.get("?types=podcast")).items[1]).toMatchObject({
      coverUrl: null,
      coverIsFallback: false,
      previewUrl: null,
    });
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#c33" } })
      .png()
      .toBuffer();
    const up = await f.app.request(
      "/api/settings/podcast-cover",
      {
        method: "POST",
        headers: { origin: ORIGIN, cookie: f.cookie, "x-csrf-token": f.csrf },
        body: png,
      },
      { incoming: { socket: { remoteAddress: "10.0.0.2" } } },
    );
    expect(up.status).toBe(200);
    const siteCover = ((await up.json()) as { coverUrl: string }).coverUrl;
    const items = (await f.get("?types=podcast")).items;
    expect(items.map((i) => i.publicId)).toEqual([own, bare]);
    expect(items[0]).toMatchObject({
      coverUrl: `https://hy.example.com/api/files/${own}/cover`,
      coverIsFallback: false,
    });
    expect(items[1]).toMatchObject({
      coverUrl: siteCover,
      coverIsFallback: true,
      previewUrl: siteCover,
    });
    expect(siteCover).toMatch(/^https:\/\/hy\.example\.com\/api\/public\/podcast-cover\.jpg\?v=/);
    // Das Cover ist kein Beitrag: keine media-Zeile, nirgends in Feed oder Verwaltungsliste
    expect(f.db.$client.prepare("select count(*) n from media").get()).toEqual({ n: 2 });
    expect((await f.get()).items).toHaveLength(2);
  });
});
