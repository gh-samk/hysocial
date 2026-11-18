import { eq } from "drizzle-orm";
import { ensureSearchIndex, media, rebuildSearchIndex } from "@hysocial/db";
import { describe, expect, it } from "vitest";
import { fixture as base } from "./test-fixture.ts";

type Hits = { items: { publicId: string; title: string }[]; nextCursor: string | null };
async function fixture() {
  const f = await base();
  const titles = async (q: string) =>
    (
      (await (await f.req("GET", `/api/public/search?q=${encodeURIComponent(q)}`)).json()) as Hits
    ).items.map((i) => i.title);
  return { ...f, titles };
}

describe("Suchindex: Konsistenz über alle Übergänge", () => {
  it("private → public findbar, public → unlisted|password|private sofort weg", async () => {
    const f = await fixture();
    const id = f.add({ title: "Alpha Sonne" });
    expect(await f.titles("alpha")).toEqual([]);
    expect((await f.patch(id, { visibility: "public" })).status).toBe(200);
    expect(await f.titles("alpha")).toEqual(["Alpha Sonne"]);
    expect(await f.titles("son")).toEqual(["Alpha Sonne"]); // Präfix
    for (const body of [
      { visibility: "unlisted" },
      { visibility: "password", password: "geheim-passwort" },
      { visibility: "private" },
    ]) {
      await f.patch(id, { visibility: "public" });
      expect(await f.titles("alpha")).toHaveLength(1);
      await f.patch(id, body);
      expect(await f.titles("alpha"), JSON.stringify(body)).toEqual([]);
    }
  });

  it("Titel, Beschreibung und Tags: neue Begriffe ja, alte nein", async () => {
    const f = await fixture();
    const id = f.add({ visibility: "public", title: "Erster" });
    await f.patch(id, {
      title: "Zweiter",
      description: "Strandurlaub",
      tags: ["Meer", "Sommer Zeit"],
    });
    expect(await f.titles("erster")).toEqual([]);
    for (const q of ["zweiter", "strandurlaub", "meer", "zeit"])
      expect(await f.titles(q), q).toEqual(["Zweiter"]);
    await f.patch(id, { tags: ["winter"] });
    expect(await f.titles("meer")).toEqual([]);
    expect(await f.titles("winter")).toEqual(["Zweiter"]);
  });

  it("Löschen entfernt den Treffer; failed/processing/uploading nie im Index", async () => {
    const f = await fixture();
    const id = f.add({ visibility: "public" });
    for (const status of ["failed", "processing", "uploading"] as const)
      f.add({ visibility: "public", status });
    rebuildSearchIndex(f.db); // dieselbe Regel wie reindexMedia
    expect(await f.titles("alpha")).toHaveLength(1);
    expect((await f.req("DELETE", `/api/media/${id}`, undefined, true)).status).toBe(204);
    expect(await f.titles("alpha")).toEqual([]);
    expect(f.db.$client.prepare("select count(*) c from search_idx").get()).toEqual({ c: 0 });
  });

  it("Retry ruft reindexMedia: ein Drift-Eintrag verschwindet", async () => {
    const f = await fixture();
    const id = f.add({ visibility: "public", status: "failed" });
    f.db.$client
      .prepare(
        "insert into media_file (id, owner_id, media_id, variant, storage_key, mime, size_bytes) values ('f1', ?, ?, 'original', 'k', 'image/png', 1)",
      )
      .run(f.ownerId, id);
    f.db.$client
      .prepare("insert into search_idx (media_id, title, description, tags) values (?,?,?,?)")
      .run(id, "Alpha", "", ""); // Drift simulieren
    expect((await f.req("POST", `/api/media/${id}/retry`, undefined, true)).status).toBe(200);
    expect(f.db.$client.prepare("select count(*) c from search_idx").get()).toEqual({ c: 0 });
  });

  it("Rebuild stellt einen zerstörten Index wieder her", async () => {
    const f = await fixture();
    f.add({ visibility: "public" });
    expect(ensureSearchIndex(f.db)).toBe(true);
    expect(await f.titles("alpha")).toHaveLength(1);
    expect(ensureSearchIndex(f.db)).toBe(false); // Zählung passt
    f.db.$client.prepare("delete from search_idx").run();
    expect(await f.titles("alpha")).toEqual([]);
    expect(ensureSearchIndex(f.db)).toBe(true);
    expect(await f.titles("alpha")).toHaveLength(1);
  });

  it("Rebuild bei gleicher Zeilenzahl, aber falschem Inhalt; unveränderter Index bleibt", async () => {
    const f = await fixture();
    const id = f.add({ visibility: "public", title: "Alpha-Öffentlich" });
    f.add({ visibility: "private", title: "Alpha-Privat" });
    rebuildSearchIndex(f.db);
    expect(ensureSearchIndex(f.db)).toBe(false);
    f.db.$client.prepare("delete from search_idx").run();
    f.db.$client
      .prepare("insert into search_idx (media_id, title, description, tags) values (?,?,?,?)")
      .run(id, "Alpha-Privat", "", ""); // eine Zeile wie vorher, aber falscher Titel
    expect(await f.titles("alpha")).toHaveLength(1);
    expect(ensureSearchIndex(f.db)).toBe(true);
    expect(ensureSearchIndex(f.db)).toBe(false);
    expect(await f.titles("öffentlich")).toHaveLength(1);
  });

  it("Besitzer-Suche findet nichts Zusätzliches", async () => {
    const f = await fixture();
    f.add({ visibility: "private", title: "Geheim" });
    f.add({ visibility: "unlisted", title: "Geheim Link" });
    const res = await f.req("GET", "/api/public/search?q=geheim", undefined, true);
    expect(((await res.json()) as { items: unknown[] }).items).toEqual([]);
  });
});

describe("Suche: Eingaben und Grenzen", () => {
  it("bösartige Eingaben: 200, nie 500", async () => {
    const f = await fixture();
    f.add({ visibility: "public", title: "Alpha NEAR OR" });
    rebuildSearchIndex(f.db);
    const evil = [
      '"',
      "*",
      ")",
      "(",
      "NEAR(",
      "NEAR(a b)",
      'a" OR "b',
      "title:alpha",
      "-alpha",
      "^",
      "'",
      ";--",
      "x".repeat(10_000),
      "",
      "   ",
      "\u0000",
    ];
    for (const q of evil) {
      const res = await f.req("GET", `/api/public/search?q=${encodeURIComponent(q)}`);
      expect(res.status, JSON.stringify(q.slice(0, 20))).toBe(200);
      expect(Array.isArray(((await res.json()) as { items: unknown[] }).items)).toBe(true);
    }
    expect((await f.req("GET", "/api/public/search")).status).toBe(200);
    expect(await f.titles("NEAR")).toEqual(["Alpha NEAR OR"]); // Operatorwort = normales Wort
    expect((await f.req("GET", "/api/public/search?q=a&cursor=%00")).status).toBe(400);
  });

  it("HTML im Titel erscheint nur als Text in JSON", async () => {
    const f = await fixture();
    f.add({ visibility: "public", title: 'Alpha "<script>alert(1)</script>' });
    rebuildSearchIndex(f.db);
    const res = await f.req("GET", "/api/public/search?q=alpha");
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(((await res.json()) as { items: { title: string }[] }).items[0]!.title).toBe(
      'Alpha "<script>alert(1)</script>',
    );
  });

  it("Rate-Limit: 31. Anfrage je IP und Minute 429, andere IP frei", async () => {
    const f = await fixture();
    for (let i = 0; i < 30; i++)
      expect(
        (await f.req("GET", "/api/public/search?q=a", undefined, false, "198.51.100.1")).status,
      ).toBe(200);
    const res = await f.req("GET", "/api/public/search?q=a", undefined, false, "198.51.100.1");
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeLessThanOrEqual(60);
    expect(
      (await f.req("GET", "/api/public/search?q=a", undefined, false, "198.51.100.2")).status,
    ).toBe(200);
  });

  it("Suchfenster räumt keine längeren Sperren anderer Schlüssel weg", async () => {
    const f = await fixture();
    f.db.$client
      .prepare("insert into rate_limit (key, count, window_start) values ('login:x', 9, ?)")
      .run(Date.now() - 5 * 60_000);
    await f.req("GET", "/api/public/search?q=a");
    expect(
      f.db.$client.prepare("select count(*) c from rate_limit where key='login:x'").get(),
    ).toEqual({ c: 1 });
  });
});

describe("Tags", () => {
  it("PATCH validiert und normalisiert; Detail nennt Tags", async () => {
    const f = await fixture();
    const id = f.add({ visibility: "public" });
    expect((await f.patch(id, { tags: ["a/b"] })).status).toBe(400);
    expect(
      (await f.patch(id, { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) })).status,
    ).toBe(400);
    const res = await f.patch(id, { tags: ["Mein Tag", "mein tag", "Zwei"] });
    expect(((await res.json()) as { tags: string[] }).tags).toEqual(["mein-tag", "zwei"]);
    await f.patch(id, { title: "ohne Tags im Body" }); // tags weggelassen = unverändert
    const pid = f.db.select().from(media).where(eq(media.id, id)).get()!.publicId;
    const detail = (await (await f.req("GET", `/api/public/media/${pid}`)).json()) as {
      tags: string[];
    };
    expect(detail.tags).toEqual(["mein-tag", "zwei"]);
    await f.patch(id, { tags: [] });
    expect(f.db.$client.prepare("select count(*) c from media_tag").get()).toEqual({ c: 0 });
  });

  it("Tag-Seite zeigt nur public + ready; ungültiger Tag 400", async () => {
    const f = await fixture();
    const ok = f.add({ visibility: "public", title: "Sichtbar" });
    const hidden = [
      f.add({ visibility: "unlisted", title: "Link" }),
      f.add({ visibility: "password", title: "Pw" }),
      f.add({ visibility: "private", title: "Privat" }),
      f.add({ visibility: "public", status: "processing", title: "Unfertig" }),
    ];
    for (const id of [ok, ...hidden])
      f.db.$client
        .prepare("insert into media_tag (media_id, owner_id, tag) values (?,?,'urlaub')")
        .run(id, f.ownerId);
    const res = await f.req("GET", "/api/public/tags/urlaub");
    expect(
      ((await res.json()) as { items: { title: string }[] }).items.map((i) => i.title),
    ).toEqual(["Sichtbar"]);
    expect(
      ((await (await f.req("GET", "/api/public/tags/nix")).json()) as { items: unknown[] }).items,
    ).toEqual([]);
    for (const bad of ["Gross", "a%22b", "a%20b", "x".repeat(41)])
      expect((await f.req("GET", `/api/public/tags/${bad}`)).status, bad).toBe(400);
  });
});
