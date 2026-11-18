import { mediaFile } from "@hysocial/db";
import { describe, expect, it } from "vitest";
import { fixture as base } from "../media/test-fixture.ts";

type Feed = {
  collection: { title: string } | null;
  items: {
    publicId: string;
    title: string;
    enclosure: { variant: string; mime: string; sizeBytes: number };
    hasFeedImage: boolean;
  }[];
};

async function fixture() {
  const f = await base();
  /** Medium samt Dateien; Standard: web (Bild: display) mit Größe 100. */
  const post = (over: Parameters<typeof f.add>[0] = {}, variants?: string[], size = 100) => {
    const id = f.add({ visibility: "public", ...over });
    const type = over.type ?? "image";
    for (const variant of variants ?? ["original", type === "image" ? "display" : "web"])
      f.db
        .insert(mediaFile)
        .values({
          id: crypto.randomUUID(),
          ownerId: f.ownerId,
          mediaId: id,
          variant: variant as "web",
          storageKey: `k/${id}/${variant}`,
          mime: variant === "web" ? "video/mp4" : "image/webp",
          sizeBytes: size,
        })
        .run();
    return id;
  };
  const pid = async (id: string) =>
    (
      (await (await f.req("GET", `/api/media/${id}`, undefined, true)).json()) as {
        publicId: string;
      }
    ).publicId;
  const feed = async (qs = "") => {
    const res = await f.req("GET", `/api/public/feed-items${qs}`);
    return { status: res.status, body: (await res.json()) as Feed };
  };
  return { ...f, post, pid, feed };
}

describe("GET /api/public/feed-items", () => {
  it("nur public + ready; nie unlisted/password/private/unfertig; nie original", async () => {
    const f = await fixture();
    f.post({ title: "Offen" });
    for (const visibility of ["unlisted", "password", "private"] as const)
      f.post({ title: visibility, visibility });
    f.post({ title: "unfertig", status: "processing" });
    const { body } = await f.feed();
    expect(body.items.map((i) => i.title)).toEqual(["Offen"]);
    expect(body.items[0]!.enclosure).toEqual({
      variant: "display",
      mime: "image/webp",
      sizeBytes: 100,
    });
    expect(JSON.stringify(body)).not.toContain("original");
  });

  it("Bild liefert display, alles andere web; fehlt die Variante, fehlt der Eintrag", async () => {
    const f = await fixture();
    f.post({ title: "Bild" });
    f.post({ title: "Reel", type: "reel" });
    f.post({ title: "ohne web", type: "video" }, ["original", "poster"]);
    const { body } = await f.feed();
    expect(body.items.map((i) => [i.title, i.enclosure.variant]).sort()).toEqual([
      ["Bild", "display"],
      ["Reel", "web"],
    ]);
  });

  it("Typ-Filter, Sortierung nach Veröffentlichung absteigend, Limit 50", async () => {
    const f = await fixture();
    const day = (n: number) => new Date(Date.UTC(2026, 0, n));
    f.post({ title: "alt", type: "reel", publishedAt: day(1) });
    f.post({ title: "neu", type: "reel", publishedAt: day(9) });
    f.post({ title: "Bild", publishedAt: day(20) });
    expect((await f.feed("?type=reel")).body.items.map((i) => i.title)).toEqual(["neu", "alt"]);
    for (let i = 0; i < 55; i++) f.post({ title: `m${i}`, type: "video" });
    expect((await f.feed("?type=video")).body.items).toHaveLength(50);
    expect((await f.feed("?type=video&limit=3")).body.items).toHaveLength(3);
  });

  it("hasFeedImage nur mit Variante feed", async () => {
    const f = await fixture();
    f.post({ title: "mit" }, ["display", "feed"]);
    f.post({ title: "ohne" });
    const got = (await f.feed()).body.items.map((i) => [i.title, i.hasFeedImage]).sort();
    expect(got).toEqual([
      ["mit", true],
      ["ohne", false],
    ]);
  });

  it("Sammlung: nur public, in Reihenfolge, ohne nicht öffentliche Beiträge", async () => {
    const f = await fixture();
    const a = f.post({ title: "A" });
    const b = f.post({ title: "B" });
    const hidden = f.post({ title: "privat", visibility: "private" });
    const col = (await (
      await f.req("POST", "/api/collections", { title: "Reise", visibility: "public" }, true)
    ).json()) as { id: string; publicId: string };
    const put = await f.req(
      "PUT",
      `/api/collections/${col.id}/items`,
      { mediaIds: [b, hidden, a] },
      true,
    );
    expect(put.status).toBe(200);
    const { body } = await f.feed(`?collection=${col.publicId}`);
    expect(body.collection?.title).toBe("Reise");
    expect(body.items.map((i) => i.title)).toEqual(["B", "A"]);
    expect(await f.pid(a)).toBeTruthy();
  });

  it("unlisted, private und unbekannte Sammlung: 404; ungültige Parameter: 400", async () => {
    const f = await fixture();
    for (const visibility of ["unlisted", "private"] as const) {
      const col = (await (
        await f.req("POST", "/api/collections", { title: visibility, visibility }, true)
      ).json()) as { publicId: string };
      expect((await f.feed(`?collection=${col.publicId}`)).status).toBe(404);
    }
    expect((await f.feed("?collection=aaaaaaaaaaaaaaaa")).status).toBe(404);
    for (const qs of ["?collection=x", "?type=nope", "?limit=abc", "?limit=1000000"])
      expect((await f.feed(qs)).status, qs).toBe(400);
  });

  it("Typ ohne Treffer: leere Liste", async () => {
    const f = await fixture();
    expect((await f.feed("?type=podcast")).body).toEqual({ collection: null, items: [] });
  });
});
