import { and, asc, eq } from "drizzle-orm";
import { collectionItem, media, mediaFile, owner } from "@hysocial/db";
import { describe, expect, it } from "vitest";
import { fixture } from "./media/test-fixture.ts";

type Col = { id: string; publicId: string; itemCount: number; visibility: string };
type PubPage = {
  title: string;
  items: { publicId: string; title: string }[];
  nextCursor: string | null;
};

async function withCollection(visibility: "public" | "unlisted" | "private" = "public") {
  const f = await fixture();
  const col = (await (
    await f.req("POST", "/api/collections", { title: "Reise", visibility }, true)
  ).json()) as Col;
  const put = (ids: string[]) =>
    f.req("PUT", `/api/collections/${col.id}/items`, { mediaIds: ids }, true);
  const view = async () =>
    (await (await f.req("GET", `/api/public/collections/${col.publicId}`)).json()) as PubPage;
  const positions = () =>
    f.db
      .select()
      .from(collectionItem)
      .where(eq(collectionItem.collectionId, col.id))
      .orderBy(asc(collectionItem.position))
      .all()
      .map((r) => r.position);
  const add = (o: Parameters<typeof f.add>[0] = {}) => f.add({ visibility: "public", ...o });
  return { ...f, add, col, put, view, positions };
}

describe("Sammlungen: Verwaltung", () => {
  it("alle Admin-Routen ohne Session 401, ohne CSRF-Token 403", async () => {
    const f = await withCollection();
    const routes: [string, string, unknown?][] = [
      ["GET", "/api/collections"],
      ["POST", "/api/collections", { title: "x" }],
      ["GET", `/api/collections/${f.col.id}`],
      ["PATCH", `/api/collections/${f.col.id}`, { title: "x" }],
      ["DELETE", `/api/collections/${f.col.id}`],
      ["PUT", `/api/collections/${f.col.id}/items`, { mediaIds: [] }],
    ];
    for (const [method, path, body] of routes) {
      expect((await f.req(method, path, body)).status, `${method} ${path}`).toBe(401);
      if (method !== "GET") {
        const noCsrf = await f.app.request(path, {
          method,
          headers: {
            "content-type": "application/json",
            origin: "https://hy.example.com",
            cookie: f.cookie,
          },
          body: JSON.stringify(body),
        });
        expect(noCsrf.status, `${method} ${path} ohne CSRF`).toBe(403);
      }
    }
    expect((await f.req("GET", "/api/collections", undefined, true)).status).toBe(200);
  });

  it("anlegen, ändern, löschen; Validierung; unbekannte IDs 404", async () => {
    const f = await withCollection("private");
    expect(f.col.visibility).toBe("private");
    expect((await f.req("POST", "/api/collections", { title: "  " }, true)).status).toBe(400);
    expect((await f.req("POST", "/api/collections", { title: "a", x: 1 }, true)).status).toBe(400);
    expect(
      (await f.req("POST", "/api/collections", { title: "a", visibility: "password" }, true))
        .status,
    ).toBe(400);
    const patched = await f.req(
      "PATCH",
      `/api/collections/${f.col.id}`,
      { title: " Neu ", visibility: "public" },
      true,
    );
    expect(await patched.json()).toMatchObject({ title: "Neu", visibility: "public" });
    expect(
      (await f.req("PATCH", `/api/collections/${f.col.id}`, { visibility: "wild" }, true)).status,
    ).toBe(400);
    for (const id of [crypto.randomUUID(), "nope", "..%2Fx"])
      for (const m of ["GET", "PATCH", "DELETE"])
        expect((await f.req(m, `/api/collections/${id}`, {}, true)).status, `${m} ${id}`).toBe(404);
    expect((await f.req("DELETE", `/api/collections/${f.col.id}`, undefined, true)).status).toBe(
      204,
    );
    expect(
      (
        (await (await f.req("GET", "/api/collections", undefined, true)).json()) as {
          items: unknown[];
        }
      ).items,
    ).toEqual([]);
  });

  it("PUT ersetzt die Liste mit Positionen 0..n-1; Detail liefert auch private Medien", async () => {
    const f = await withCollection();
    const [a, b, c] = [
      f.add({ title: "A" }),
      f.add({ visibility: "private", title: "B" }),
      f.add({ title: "C" }),
    ];
    expect((await f.put([c, a, b])).status).toBe(200);
    expect(f.positions()).toEqual([0, 1, 2]);
    const detail = (await (
      await f.req("GET", `/api/collections/${f.col.id}`, undefined, true)
    ).json()) as {
      items: { id: string; title: string }[];
      itemCount: number;
    };
    expect(detail.items.map((i) => i.title)).toEqual(["C", "A", "B"]);
    expect(detail.itemCount).toBe(3);
    await f.put([b]);
    expect(f.positions()).toEqual([0]);
    await f.put([]);
    expect(f.positions()).toEqual([]);
  });

  it("PUT atomar: Duplikat, unbekannte, fremde, ungültige IDs und Überlänge 400, nichts geändert", async () => {
    const f = await withCollection();
    const a = f.add();
    const b = f.add();
    await f.put([a, b]);
    const otherOwner = crypto.randomUUID();
    f.db
      .insert(owner)
      .values({ id: otherOwner, name: "X", email: "x@example.com", createdAt: new Date() })
      .run();
    const foreign = f.add({ ownerId: otherOwner });
    const bad: unknown[][] = [
      [b, a, a],
      [b, crypto.randomUUID()],
      [b, foreign],
      [b, "nope"],
      Array.from({ length: 501 }, () => crypto.randomUUID()),
    ];
    for (const ids of bad) expect((await f.put(ids as string[])).status).toBe(400);
    expect(
      (await f.req("PUT", `/api/collections/${f.col.id}/items`, { mediaIds: [a], extra: 1 }, true))
        .status,
    ).toBe(400);
    const rows = f.db.select().from(collectionItem).orderBy(asc(collectionItem.position)).all();
    expect(rows.map((r) => r.mediaId)).toEqual([a, b]);
  });
});

describe("Sammlungen: öffentliche Sicht", () => {
  it("public-Sammlung zeigt nur public + ready, in Reihenfolge", async () => {
    const f = await withCollection("public");
    const ids = [
      f.add({ title: "Eins", visibility: "public" }),
      f.add({ title: "Link", visibility: "unlisted" }),
      f.add({ title: "Pw", visibility: "password" }),
      f.add({ title: "Privat", visibility: "private" }),
      f.add({ title: "Unfertig", visibility: "public", status: "processing" }),
      f.add({ title: "Zwei", visibility: "public" }),
    ];
    await f.put([ids[5]!, ...ids.slice(0, 5)]);
    const v = await f.view();
    expect(v.items.map((i) => i.title)).toEqual(["Zwei", "Eins"]);
    const text = JSON.stringify(v);
    expect(text).not.toMatch(/Link|Pw|Privat|Unfertig|passwordHash|storageKey|original/);
  });

  it("unlisted-Sammlung: per Link, noindex, public + unlisted-Medien, nicht in der Liste", async () => {
    const f = await withCollection("unlisted");
    const ids = [
      f.add({ title: "Eins", visibility: "public" }),
      f.add({ title: "Link", visibility: "unlisted" }),
      f.add({ title: "Pw", visibility: "password" }),
      f.add({ title: "Privat", visibility: "private" }),
    ];
    await f.put(ids);
    const res = await f.req("GET", `/api/public/collections/${f.col.publicId}`);
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect(((await res.json()) as PubPage).items.map((i) => i.title)).toEqual(["Eins", "Link"]);
    const list = (await (await f.req("GET", "/api/public/collections")).json()) as {
      items: unknown[];
    };
    expect(list.items).toEqual([]);
  });

  it("private oder unbekannt: 404 auch für den Besitzer in der öffentlichen Route", async () => {
    const f = await withCollection("private");
    for (const pid of [f.col.publicId, "aaaaaaaaaaaaaaaa", "../x", "x"]) {
      expect((await f.req("GET", `/api/public/collections/${pid}`)).status, pid).toBe(404);
      expect((await f.req("GET", `/api/public/collections/${pid}`, undefined, true)).status).toBe(
        404,
      );
    }
    expect((await f.req("GET", `/api/public/collections/${f.col.publicId}?cursor=x`)).status).toBe(
      404,
    );
  });

  it("Liste: nur public-Sammlungen, itemCount zählt nur Sichtbares", async () => {
    const f = await withCollection("public");
    await f.put([f.add({ visibility: "public" }), f.add({ visibility: "private" })]);
    await f.req("POST", "/api/collections", { title: "Geheim", visibility: "private" }, true);
    const list = (await (await f.req("GET", "/api/public/collections")).json()) as {
      items: { publicId: string; itemCount: number; id?: string }[];
    };
    expect(list.items).toEqual([
      expect.objectContaining({ publicId: f.col.publicId, itemCount: 1 }),
    ]);
    expect(JSON.stringify(list)).not.toContain("Geheim");
    expect(list.items[0]!.id).toBeUndefined();
  });

  it("Verwaltungsliste: covers mit Vorschau-URLs der ersten Beiträge, höchstens vier", async () => {
    const f = await withCollection();
    const ids = Array.from({ length: 5 }, () => f.add());
    for (const id of ids)
      f.db
        .insert(mediaFile)
        .values({
          id: crypto.randomUUID(),
          ownerId: f.ownerId,
          mediaId: id,
          variant: "thumb",
          mime: "image/webp",
          storageKey: `k/${id}`,
          sizeBytes: 1,
        })
        .run();
    await f.put(ids);
    const list = (await (await f.req("GET", "/api/collections", undefined, true)).json()) as {
      items: { covers: string[] }[];
    };
    expect(list.items[0]!.covers).toHaveLength(4);
    expect(list.items[0]!.covers[0]).toContain("/thumb");
  });

  it("Sichtbarkeitswechsel eines Mediums wirkt sofort; ein Medium in zwei Sammlungen", async () => {
    const f = await withCollection("public");
    const second = (await (
      await f.req("POST", "/api/collections", { title: "Zwei", visibility: "public" }, true)
    ).json()) as Col;
    const m = f.add({ title: "Geteilt" });
    await f.put([m]);
    await f.req("PUT", `/api/collections/${second.id}/items`, { mediaIds: [m] }, true);
    const inSecond = async () =>
      ((await (await f.req("GET", `/api/public/collections/${second.publicId}`)).json()) as PubPage)
        .items.length;
    expect((await f.view()).items).toHaveLength(1);
    expect(await inSecond()).toBe(1);
    await f.patch(m, { visibility: "private" });
    expect((await f.view()).items).toHaveLength(0);
    expect(await inSecond()).toBe(0);
    await f.patch(m, { visibility: "public" });
    expect((await f.view()).items).toHaveLength(1);
  });

  it("Medium löschen entfernt die Zuordnung, Reihenfolge bleibt lückenlos", async () => {
    const f = await withCollection("public");
    const [a, b, c] = [f.add({ title: "A" }), f.add({ title: "B" }), f.add({ title: "C" })];
    await f.put([a, b, c]);
    expect((await f.req("DELETE", `/api/media/${b}`, undefined, true)).status).toBe(204);
    expect(f.positions()).toEqual([0, 1]);
    expect((await f.view()).items.map((i) => i.title)).toEqual(["A", "C"]);
    expect(
      f.db
        .select()
        .from(media)
        .where(and(eq(media.id, b)))
        .all(),
    ).toEqual([]);
  });

  it("Paginierung nach Position; ungültiger Cursor 400", async () => {
    const f = await withCollection("public");
    const ids = Array.from({ length: 30 }, (_, i) => f.add({ title: `M${i}` }));
    await f.put(ids);
    const p1 = await f.view();
    expect(p1.items).toHaveLength(24);
    expect(p1.nextCursor).toBe("23");
    const p2 = (await (
      await f.req("GET", `/api/public/collections/${f.col.publicId}?cursor=${p1.nextCursor}`)
    ).json()) as PubPage;
    expect(p2.items.map((i) => i.title)).toEqual(ids.slice(24).map((_, i) => `M${24 + i}`));
    expect(p2.nextCursor).toBeNull();
    expect((await f.req("GET", `/api/public/collections/${f.col.publicId}?cursor=-1`)).status).toBe(
      400,
    );
  });
});
