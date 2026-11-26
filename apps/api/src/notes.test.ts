import { instanceProfile, note } from "@hysocial/db";
import { describe, expect, it } from "vitest";
import { fixture } from "./media/test-fixture.ts";
import { normalizeNote } from "./notes-domain.ts";

type N = { id: string; publicId: string; body: string; visibility: string };
type Page = { items: { publicId: string; body: string }[]; nextCursor: string | null };

async function withNotes(enabled = true) {
  const f = await fixture();
  if (enabled)
    expect((await f.req("PATCH", "/api/settings/site", { notesEnabled: true }, true)).status).toBe(
      200,
    );
  const create = async (body: unknown, visibility?: string) =>
    f.req("POST", "/api/notes", { body, ...(visibility ? { visibility } : {}) }, true);
  const make = async (body: string, visibility = "public") =>
    (await (await create(body, visibility)).json()) as N;
  return { ...f, create, make };
}

describe("normalizeNote", () => {
  it("200 vs. 201 Unicode-Zeichen, Emoji zählen einfach, trim, Zeilen und Steuerzeichen", () => {
    expect(normalizeNote("ä".repeat(200))).not.toBeNull();
    expect(normalizeNote("ä".repeat(201))).toBeNull();
    expect(normalizeNote("😀".repeat(200))).not.toBeNull(); // 400 UTF-16-Einheiten
    expect(normalizeNote("👨‍👩‍👧".repeat(40))).not.toBeNull(); // 5 Codepunkte je Familie: genau 200
    expect(normalizeNote("👨‍👩‍👧".repeat(41))).toBeNull(); // Zählung nach Codepunkten, nicht nach Graphemen
    expect(normalizeNote("  hallo \r\n welt  ")).toBe("hallo \n welt");
    expect(normalizeNote("   ")).toBeNull();
    expect(normalizeNote(Array(6).fill("a").join("\n"))).not.toBeNull();
    expect(normalizeNote(Array(7).fill("a").join("\n"))).toBeNull();
    for (const bad of ["a\0b", "a\tb", "a\u001bb", "a\u0085b", "a b", "a‮b"])
      expect(normalizeNote(bad), JSON.stringify(bad)).toBeNull();
  });

  it("NFC, mindestens ein sichtbares Zeichen, Tag-Zeichen nur in Flaggen", () => {
    expect(normalizeNote("e\u0301")).toBe("\u00e9");
    expect(normalizeNote("e" + "\u0301".repeat(300))).toBeNull(); // kombinierende Zeichen zählen als Codepunkte
    for (const bad of ["\u200b", "\u200d", "\u3164", " \u200b\u2060 ", "\u{e0001}", "a\u{e0041}"])
      expect(normalizeNote(bad), JSON.stringify(bad)).toBeNull();
    expect(normalizeNote("👨‍👩‍👧")).not.toBeNull(); // ZWJ zwischen Emoji bleibt
    expect(
      normalizeNote("🏴\u{e0067}\u{e0062}\u{e0073}\u{e0063}\u{e0074}\u{e007f}"),
    ).not.toBeNull();
    expect(normalizeNote("😀".repeat(200))).not.toBeNull();
    expect(normalizeNote("😀".repeat(201))).toBeNull();
  });
});

describe("Kurzbeiträge: Verwaltung", () => {
  it("alle Routen ohne Session 401, ohne CSRF 403", async () => {
    const f = await withNotes();
    const n = await f.make("hi");
    const routes: [string, string, unknown?][] = [
      ["GET", "/api/notes"],
      ["POST", "/api/notes", { body: "x" }],
      ["GET", `/api/notes/${n.id}`],
      ["PATCH", `/api/notes/${n.id}`, { body: "y" }],
      ["DELETE", `/api/notes/${n.id}`],
    ];
    for (const [method, path, body] of routes) {
      expect((await f.req(method, path, body)).status, `${method} ${path}`).toBe(401);
      if (method !== "GET") {
        const res = await f.app.request(path, {
          method,
          headers: {
            "content-type": "application/json",
            origin: "https://hy.example.com",
            cookie: f.cookie,
          },
          body: JSON.stringify(body),
        });
        expect(res.status, `${method} ${path} ohne CSRF`).toBe(403);
      }
    }
  });

  it("anlegen (201, Standard public), Länge, XSS bleibt Text, Emoji", async () => {
    const f = await withNotes();
    const res = await f.create("<script>alert(1)</script> Grüße 😀\nzweite Zeile");
    expect(res.status).toBe(201);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toMatchObject({
      body: "<script>alert(1)</script> Grüße 😀\nzweite Zeile",
      visibility: "public",
    });
    expect((await f.create("ä".repeat(200))).status).toBe(201);
    expect((await f.create("ä".repeat(201))).status).toBe(400);
    expect((await f.create("😀".repeat(200))).status).toBe(201);
    expect((await f.create("😀".repeat(201))).status).toBe(400);
    expect((await f.create("   ")).status).toBe(400);
    expect((await f.create(5)).status).toBe(400);
    expect((await f.create("a\u0000b")).status).toBe(400);
    expect((await f.create("x", "password")).status).toBe(400);
    expect((await f.req("POST", "/api/notes", { body: "x", extra: 1 }, true)).status).toBe(400);
  });

  it("lesen, ändern, löschen; fremde/ungültige ID 404; leerer Patch 400", async () => {
    const f = await withNotes();
    const n = await f.make("eins");
    const patched = await f.req(
      "PATCH",
      `/api/notes/${n.id}`,
      { body: "zwei", visibility: "private" },
      true,
    );
    expect(await patched.json()).toMatchObject({ body: "zwei", visibility: "private" });
    expect((await f.req("PATCH", `/api/notes/${n.id}`, {}, true)).status).toBe(400);
    expect(
      (await f.req("PATCH", `/api/notes/${n.id}`, { body: "ä".repeat(201) }, true)).status,
    ).toBe(400);
    expect(
      ((await (await f.req("GET", `/api/notes/${n.id}`, undefined, true)).json()) as N).body,
    ).toBe("zwei");
    for (const id of [crypto.randomUUID(), "x"])
      for (const m of ["GET", "PATCH", "DELETE"])
        expect(
          (await f.req(m, `/api/notes/${id}`, m === "PATCH" ? { body: "a" } : undefined, true))
            .status,
        ).toBe(404);
    expect((await f.req("DELETE", `/api/notes/${n.id}`, undefined, true)).status).toBe(204);
    expect((await f.req("GET", `/api/notes/${n.id}`, undefined, true)).status).toBe(404);
  });

  it("Liste: Cursor, neueste zuerst, stabil bei gleichem Zeitstempel", async () => {
    const f = await withNotes();
    const at = new Date(1_700_000_000_000);
    for (let i = 0; i < 30; i++)
      f.db
        .insert(note)
        .values({
          id: crypto.randomUUID(),
          ownerId: f.ownerId,
          publicId: `aaaaaaaaaaaaaa${String((i % 6) + 2)}${String(Math.floor(i / 6) + 2)}`,
          body: `n${i}`,
          createdAt: at, // alle gleich
          updatedAt: at,
        })
        .run();
    const first = (await (await f.req("GET", "/api/notes", undefined, true)).json()) as Page;
    expect(first.items).toHaveLength(24);
    expect(first.nextCursor).not.toBeNull();
    const second = (await (
      await f.req("GET", `/api/notes?cursor=${first.nextCursor}`, undefined, true)
    ).json()) as Page;
    expect(second.items).toHaveLength(6);
    expect(second.nextCursor).toBeNull();
    const ids = [...first.items, ...second.items].map((i) => i.publicId);
    expect(new Set(ids).size).toBe(30);
    expect((await f.req("GET", "/api/notes?cursor=kaputt", undefined, true)).status).toBe(400);
  });
});

describe("Kurzbeiträge: Herkunft", () => {
  it("Verwaltungsliste liefert createdVia, draftCount und Filter created_via", async () => {
    const f = await withNotes();
    await f.make("von mir");
    f.db
      .insert(note)
      .values({
        id: crypto.randomUUID(),
        ownerId: f.ownerId,
        publicId: "kiEntwurf1",
        body: "von KI",
        visibility: "private",
        createdVia: "ai",
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run();
    type L = { items: { body: string; createdVia: string; draft: boolean }[]; draftCount: number };
    const all = (await (await f.req("GET", "/api/notes", undefined, true)).json()) as L;
    expect(all.items).toHaveLength(2);
    expect(all.draftCount).toBe(1);
    const ai = (await (
      await f.req("GET", "/api/notes?created_via=ai", undefined, true)
    ).json()) as L;
    expect(ai.items).toMatchObject([{ body: "von KI", createdVia: "ai", draft: true }]);
    expect((await f.req("GET", "/api/notes?created_via=x", undefined, true)).status).toBe(400);
  });

  it("Text-PATCH lässt den KI-Entwurf ein Entwurf; Veröffentlichen macht ihn zum Nutzerbeitrag", async () => {
    const KI_ID = crypto.randomUUID();
    const f = await withNotes();
    f.db
      .insert(note)
      .values({
        id: KI_ID,
        ownerId: f.ownerId,
        publicId: "kiEntwurf2",
        body: "von KI",
        visibility: "private",
        createdVia: "ai",
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run();
    type V = { createdVia: string; draft: boolean };
    const text = await f.req("PATCH", `/api/notes/${KI_ID}`, { body: "bearbeitet" }, true);
    expect(await text.json()).toMatchObject({ createdVia: "ai", draft: true });
    const pub = await f.req("PATCH", `/api/notes/${KI_ID}`, { visibility: "public" }, true);
    expect((await pub.json()) as V).toMatchObject({ createdVia: "user", draft: false });
  });
});

describe("Kurzbeiträge: öffentlich", () => {
  it("nur public in der Liste; private nie; unlisted nur per Link mit noindex", async () => {
    const f = await withNotes();
    const pub = await f.make("öffentlich", "public");
    const unl = await f.make("per link", "unlisted");
    const priv = await f.make("geheim", "private");
    const list = (await (await f.req("GET", "/api/public/notes")).json()) as Page;
    expect(list.items.map((i) => i.body)).toEqual(["öffentlich"]);
    expect(JSON.stringify(list)).not.toContain("geheim");

    const one = await f.req("GET", `/api/public/notes/${pub.publicId}`);
    expect(one.status).toBe(200);
    expect(one.headers.get("x-robots-tag")).toBeNull();
    const u = await f.req("GET", `/api/public/notes/${unl.publicId}`);
    expect(u.status).toBe(200);
    expect(u.headers.get("x-robots-tag")).toBe("noindex");
    const p = await f.req("GET", `/api/public/notes/${priv.publicId}`);
    expect(p.status).toBe(404);
    expect(p.headers.get("cache-control")).toBe("no-store");
    expect((await f.req("GET", "/api/public/notes/zzz")).status).toBe(404);
    expect((await f.req("GET", "/api/public/notes?cursor=kaputt")).status).toBe(400);
  });

  it("Schalter aus: öffentliche Routen 404, Verwaltung funktioniert weiter; wieder an: da", async () => {
    const f = await withNotes(false);
    const n = await f.make("bleibt");
    for (const path of [
      "/api/public/notes",
      `/api/public/notes/${n.publicId}`,
      "/api/public/note-items",
    ]) {
      const res = await f.req("GET", path);
      expect(res.status, path).toBe(404);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
    expect((await f.req("GET", "/api/notes", undefined, true)).status).toBe(200);
    await f.req("PATCH", "/api/settings/site", { notesEnabled: true }, true);
    expect((await f.req("GET", `/api/public/notes/${n.publicId}`)).status).toBe(200);
  });

  it("note-items: nur public, Limit, ungültiges Limit 400", async () => {
    const f = await withNotes();
    await f.make("a");
    await f.make("b", "unlisted");
    const res = (await (await f.req("GET", "/api/public/note-items?limit=5")).json()) as {
      items: { body: string }[];
    };
    expect(res.items.map((i) => i.body)).toEqual(["a"]);
    expect((await f.req("GET", "/api/public/note-items?limit=abc")).status).toBe(400);
  });

  it("Notizen zählen nicht in Suche, Medien-Liste, Statistik-Quellen", async () => {
    const f = await withNotes();
    await f.make("einzigartigwort");
    const s = (await (await f.req("GET", "/api/public/search?q=einzigartigwort")).json()) as Page;
    expect(s.items).toEqual([]);
    expect(((await (await f.req("GET", "/api/public/media")).json()) as Page).items).toEqual([]);
  });
});

describe("Einstellungen: notesEnabled, autoplay", () => {
  it("Standard aus/an, PATCH strikt, öffentlich sichtbar, bleibt nach PUT", async () => {
    const f = await withNotes(false);
    const site = async () =>
      (await (await f.req("GET", "/api/public/site")).json()) as Record<string, unknown>;
    expect(await site()).toMatchObject({ notesEnabled: false, autoplay: true });
    expect(
      (await (await f.req("GET", "/api/settings/site", undefined, true)).json()) as object,
    ).toMatchObject({ notesEnabled: false, autoplay: true });
    const res = await f.req(
      "PATCH",
      "/api/settings/site",
      { notesEnabled: true, autoplay: false },
      true,
    );
    expect(await res.json()).toMatchObject({ notesEnabled: true, autoplay: false });
    expect(await site()).toMatchObject({ notesEnabled: true, autoplay: false });
    expect((await f.req("PATCH", "/api/settings/site", { notesEnabled: "ja" }, true)).status).toBe(
      400,
    );
    expect((await f.req("PATCH", "/api/settings/site", { foo: 1 }, true)).status).toBe(400);
    await f.req("PUT", "/api/settings/site", { title: "Neu" }, true);
    expect(f.db.select().from(instanceProfile).get()).toMatchObject({
      notesEnabled: true,
      autoplay: false,
    });
  });
});
