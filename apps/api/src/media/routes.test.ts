import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { job, media, mediaFile, owner, rateLimit } from "@hysocial/db";
import { localStorage, storageKey, type Variant } from "@hysocial/storage";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { createOwner, env, ORIGIN, setup } from "../test-helpers.ts";
import { uploadDir } from "../uploads.ts";
import { publicId } from "./domain.ts";

const PW = "geheim-passwort";

async function fixture() {
  const t = setup();
  const o = await createOwner(t);
  const ownerId = t.db.select().from(owner).get()!.id;
  const storage = localStorage(mkdtempSync(join(tmpdir(), "hy-routes-")));
  const app = createApp(env, t.db, { storage });
  const req = (
    method: string,
    path: string,
    body?: unknown,
    o2: { admin?: boolean; csrf?: boolean; cookie?: string; ip?: string } = {},
  ) =>
    app.request(
      path,
      {
        method,
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          "x-forwarded-for": o2.ip ?? "203.0.113.7",
          cookie: [o2.admin ? o.cookie : "", o2.cookie ?? ""].filter(Boolean).join("; "),
          ...(o2.admin && o2.csrf !== false ? { "x-csrf-token": o.csrf } : {}),
        },
        body: body === undefined || method === "GET" ? undefined : JSON.stringify(body),
      },
      { incoming: { socket: { remoteAddress: "10.0.0.2" } } },
    );
  const admin = (method: string, path: string, body?: unknown) =>
    req(method, path, body, { admin: true });

  let n = 0;
  async function add(
    over: Partial<typeof media.$inferInsert> = {},
    variants: Variant[] = ["web", "thumb", "original"],
  ) {
    const id = crypto.randomUUID();
    const pid = publicId();
    const at = new Date(1_700_000_000_000 + n++);
    t.db
      .insert(media)
      .values({
        id,
        ownerId,
        publicId: pid,
        type: "video",
        title: `T${n}`,
        visibility: "public",
        status: "ready",
        createdAt: at,
        updatedAt: at,
        ...over,
      })
      .run();
    const keys: string[] = [];
    for (const variant of variants) {
      const key = storageKey(id, variant, "bin");
      await storage.put(key, Readable.from(["abc"]), 3);
      keys.push(key);
      t.db
        .insert(mediaFile)
        .values({
          id: crypto.randomUUID(),
          ownerId,
          mediaId: id,
          variant,
          storageKey: key,
          mime: "video/mp4",
          sizeBytes: 3,
        })
        .run();
    }
    return { id, pid, keys };
  }
  return { ...t, app, req, admin, add, storage, ownerId };
}

type Item = { publicId: string; id?: string };
type Page = { items: Item[]; nextCursor: string | null };

describe("Verwaltungs-API: Zugriff", () => {
  it("alle Admin-Routen ohne Session 401, ohne CSRF-Token 403", async () => {
    const f = await fixture();
    const m = await f.add();
    const routes: [string, string, unknown?][] = [
      ["GET", "/api/media"],
      ["GET", `/api/media/${m.id}`],
      ["PATCH", `/api/media/${m.id}`, { title: "x" }],
      ["DELETE", `/api/media/${m.id}`],
      ["POST", `/api/media/${m.id}/retry`],
    ];
    for (const [method, path, body] of routes) {
      expect((await f.req(method, path, body)).status, `${method} ${path}`).toBe(401);
      if (method !== "GET")
        expect((await f.req(method, path, body, { admin: true, csrf: false })).status).toBe(403);
    }
    expect((await f.admin("GET", `/api/media/${m.id}`)).status).toBe(200);
  });

  it("öffentliche Detailantwort nennt nie die Variante original, die Verwaltung schon", async () => {
    const f = await fixture();
    const m = await f.add({ visibility: "public" });
    const pub = await (await f.req("GET", `/api/public/media/${m.pid}`)).text();
    expect(pub).not.toContain("original");
    const own = await (await f.admin("GET", `/api/media/${m.id}`)).text();
    expect(own).toContain("/original");
  });

  it("Verwaltung findet einen Beitrag auch über die öffentliche Kennung (Bearbeiten-Knopf im Feed); ohne Session 401", async () => {
    const f = await fixture();
    const m = await f.add({ visibility: "private" });
    const res = await f.admin("GET", `/api/media/${m.pid}`);
    expect(res.status).toBe(200);
    expect((await res.json()).id).toBe(m.id);
    expect((await f.req("GET", `/api/media/${m.pid}`)).status).toBe(401);
  });

  it("unbekannte und ungültige IDs: 404", async () => {
    const f = await fixture();
    for (const id of [crypto.randomUUID(), "nope", "..%2Fx"])
      for (const method of ["GET", "PATCH", "DELETE"])
        expect((await f.admin(method, `/api/media/${id}`, {})).status, `${method} ${id}`).toBe(404);
  });

  it("Antworten enthalten publicId, nie Storage-Keys oder Hash; Links aus APP_URL", async () => {
    const f = await fixture();
    const m = await f.add({ visibility: "private" });
    await f.admin("PATCH", `/api/media/${m.id}`, { visibility: "password", password: PW });
    const res = await f.admin("GET", `/api/media/${m.id}`);
    const text = await res.text();
    const json = JSON.parse(text) as {
      publicId: string;
      hasPassword: boolean;
      files: { url: string }[];
    };
    expect(json.publicId).toBe(m.pid);
    expect(json.hasPassword).toBe(true);
    expect(text).not.toMatch(/argon2|storageKey|media\/[0-9a-f-]{36}\/|passwordHash/);
    for (const file of json.files)
      expect(file.url.startsWith(`${ORIGIN}/api/files/${m.pid}/`)).toBe(true);
    const list = await (await f.admin("GET", "/api/media")).text();
    expect(list).not.toMatch(/argon2|passwordHash|storageKey/);
  });

  it("Liste: Filter auf Typ/Status/Sichtbarkeit und Titelsuche, ungültiger Filter 400", async () => {
    const f = await fixture();
    await f.add({ type: "image", visibility: "private", title: "Hafen 100%" });
    await f.add({ type: "video", status: "processing", visibility: "public", title: "Wellen" });
    const q = async (s: string) =>
      ((await (await f.admin("GET", `/api/media?${s}`)).json()) as Page).items;
    expect(await q("")).toHaveLength(2);
    expect(await q("type=image")).toHaveLength(1);
    expect(await q("status=processing")).toHaveLength(1);
    expect(await q("visibility=public")).toHaveLength(1);
    expect(await q("q=hafen")).toHaveLength(1);
    expect(await q("q=%25")).toHaveLength(1); // "%" gilt wörtlich, nicht als Platzhalter
    expect(await q("q=_")).toHaveLength(0);
    expect((await f.admin("GET", "/api/media?type=zzz")).status).toBe(400);
    expect((await f.admin("GET", "/api/media?visibility=zzz")).status).toBe(400);
  });
});

describe("Passwort und Sichtbarkeit (PATCH)", () => {
  it("Passwort nur als argon2id-Hash gespeichert; Pflicht, Mindestlänge, nicht ohne Stufe", async () => {
    const f = await fixture();
    const m = await f.add({ visibility: "private" });
    const patch = (body: unknown) => f.admin("PATCH", `/api/media/${m.id}`, body);
    expect((await patch({ visibility: "password" })).status).toBe(400);
    expect((await patch({ visibility: "password", password: "kurz" })).status).toBe(400);
    expect((await patch({ password: PW })).status).toBe(400); // Stufe bleibt private
    expect((await patch({ visibility: "wild" })).status).toBe(400);
    expect((await patch({ title: "x", unbekannt: 1 })).status).toBe(400);
    expect((await patch({ visibility: "password", password: PW, title: " Titel " })).status).toBe(
      200,
    );
    const row = f.db.select().from(media).where(eq(media.id, m.id)).get()!;
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    expect(row.passwordHash).not.toContain(PW);
    expect(row.title).toBe("Titel");
    // Zurück auf public räumt den Hash weg.
    await patch({ visibility: "public" });
    expect(f.db.select().from(media).where(eq(media.id, m.id)).get()!.passwordHash).toBeNull();
  });

  it("nach Wechsel auf private liefern alte Signaturen und Seite 404", async () => {
    const f = await fixture();
    const m = await f.add();
    const detail = (await (await f.req("GET", `/api/public/media/${m.pid}`)).json()) as {
      files: { variant: string; url: string }[];
    };
    const url = new URL(detail.files.find((x) => x.variant === "web")!.url);
    const path = url.pathname + url.search;
    expect((await f.app.request(path)).status).toBe(200);
    await f.admin("PATCH", `/api/media/${m.id}`, { visibility: "private" });
    expect((await f.app.request(path)).status).toBe(404);
    expect((await f.req("GET", `/api/public/media/${m.pid}`)).status).toBe(404);
  });
});

describe("Öffentliche Liste und Detail", () => {
  it("Liste enthält nie unlisted/password/private/nicht fertige", async () => {
    const f = await fixture();
    const ok = await f.add({ type: "image" });
    for (const visibility of ["unlisted", "password", "private"] as const)
      await f.add({ visibility });
    for (const status of ["uploading", "processing", "failed"] as const) await f.add({ status });
    const res = await f.req("GET", "/api/public/media");
    const body = (await res.json()) as { items: (Item & { previewUrl: string | null })[] };
    expect(body.items.map((i) => i.publicId)).toEqual([ok.pid]);
    expect(body.items[0]!.previewUrl).toBe(`${ORIGIN}/api/files/${ok.pid}/thumb`);
    expect(JSON.stringify(body)).not.toMatch(/visibility|status|"id"|media\//);
    expect(
      ((await (await f.req("GET", "/api/public/media?type=video")).json()) as Page).items,
    ).toHaveLength(0);
  });

  it("Detail: public/unlisted direkt, private/password ohne Cookie/nicht fertig 404", async () => {
    const f = await fixture();
    const get = (pid: string) => f.req("GET", `/api/public/media/${pid}`);
    const pub = await f.add();
    const unl = await f.add({ visibility: "unlisted" });
    const res = await get(unl.pid);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    expect((await get(pub.pid)).headers.get("x-robots-tag")).toBeNull();
    for (const over of [
      { visibility: "private" },
      { visibility: "password" },
      { status: "processing" },
    ] as const)
      expect((await get((await f.add(over)).pid)).status).toBe(404);
    // auch der Besitzer bekommt öffentlich nur, was Fremde bekommen; er nutzt /api/media/:id
    const priv = await f.add({ visibility: "private" });
    expect(
      (await f.req("GET", `/api/public/media/${priv.pid}`, undefined, { admin: true })).status,
    ).toBe(404);
    expect((await f.admin("GET", `/api/media/${priv.id}`)).status).toBe(200);
    expect((await get("../x")).status).toBe(404);
  });

  it("Cursor-Paginierung stabil bei gleichen Zeitstempeln", async () => {
    const f = await fixture();
    const at = new Date(1_700_000_000_000);
    for (let i = 0; i < 30; i++) await f.add({ createdAt: at }, []);
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res = (await (
        await f.req("GET", `/api/public/media${cursor ? `?cursor=${cursor}` : ""}`)
      ).json()) as Page;
      seen.push(...res.items.map((i) => i.publicId));
      cursor = res.nextCursor;
      pages++;
    } while (cursor);
    expect(pages).toBe(2);
    expect(new Set(seen).size).toBe(30);
    // Reihenfolge = (created_at, id) absteigend, unabhängig von Einfügereihenfolge
    const ids = f.db
      .select()
      .from(media)
      .all()
      .sort((a, b) => (a.id < b.id ? 1 : -1));
    expect(seen).toEqual(ids.map((m) => m.publicId));
    expect((await f.req("GET", "/api/public/media?cursor=kaputt")).status).toBe(400);
  });
});

describe("Entsperren", () => {
  async function locked() {
    const f = await fixture();
    const m = await f.add({ visibility: "private" });
    await f.admin("PATCH", `/api/media/${m.id}`, { visibility: "password", password: PW });
    const unlock = (password: string, ip?: string) =>
      f.req("POST", `/api/media/${m.pid}/unlock`, { password }, { ip });
    return { ...f, m, unlock };
  }

  it("richtiges Passwort setzt Cookie, Cookie öffnet Detail; falsches 401", async () => {
    const f = await locked();
    expect((await f.unlock("falsch-falsch")).status).toBe(401);
    const ok = await f.unlock(PW);
    expect(ok.status).toBe(204);
    const setCookie = ok.headers.get("set-cookie")!;
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/Max-Age=43200/i);
    const cookie = setCookie.split(";")[0]!;
    const res = await f.req("GET", `/api/public/media/${f.m.pid}`, undefined, { cookie });
    expect(res.status).toBe(200);
    expect(res.headers.get("x-robots-tag")).toBe("noindex");
    // Cookie gilt nur für dieses Medium
    const other = await f.add({ visibility: "password", passwordHash: "x" });
    expect(
      (await f.req("GET", `/api/public/media/${other.pid}`, undefined, { cookie })).status,
    ).toBe(404);
    // Neues Passwort macht das Cookie ungültig
    await f.admin("PATCH", `/api/media/${f.m.id}`, { password: "ganz-neues-passwort" });
    expect((await f.req("GET", `/api/public/media/${f.m.pid}`, undefined, { cookie })).status).toBe(
      404,
    );
  });

  it("falsches Passwort zählt ins Rate-Limit; danach auch das richtige 429", async () => {
    const f = await locked();
    for (let i = 0; i < 5; i++) expect((await f.unlock("falsch-falsch")).status).toBe(401);
    expect(
      f.db
        .select()
        .from(rateLimit)
        .all()
        .some((r) => /^[0-9a-f]{32}$/.test(r.key)),
    ).toBe(true);
    const res = await f.unlock(PW);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
    expect(res.headers.get("set-cookie")).toBeNull();
    // andere IP ist nicht betroffen
    expect((await f.unlock(PW, "198.51.100.9")).status).toBe(204);
  });

  it("Nicht-Passwort-Medien, unbekannte IDs und ungültige Bodies", async () => {
    const f = await locked();
    const pub = await f.add();
    expect((await f.req("POST", `/api/media/${pub.pid}/unlock`, { password: PW })).status).toBe(
      404,
    );
    expect((await f.req("POST", `/api/media/${publicId()}/unlock`, { password: PW })).status).toBe(
      404,
    );
    expect((await f.req("POST", `/api/media/${f.m.pid}/unlock`, { password: 5 })).status).toBe(400);
    expect(
      (await f.req("POST", `/api/media/${f.m.pid}/unlock`, {}, { ip: "198.51.100.5" })).status,
    ).toBe(400);
  });
});

describe("DELETE und Retry", () => {
  it("DELETE entfernt Dateien, tmp-Reste und Zeilen", async () => {
    const f = await fixture();
    const m = await f.add({}, ["web", "thumb", "original"]);
    mkdirSync(uploadDir(env), { recursive: true });
    const tmp = join(uploadDir(env), m.id);
    writeFileSync(tmp, "x");
    writeFileSync(`${tmp}.json`, "{}");
    f.db
      .insert(job)
      .values({
        id: crypto.randomUUID(),
        ownerId: f.ownerId,
        mediaId: m.id,
        kind: "process",
        runAfter: new Date(),
        createdAt: new Date(),
      })
      .run();
    for (const k of m.keys) expect(await f.storage.stat(k)).not.toBeNull();
    expect((await f.admin("DELETE", `/api/media/${m.id}`)).status).toBe(204);
    for (const k of m.keys) expect(await f.storage.stat(k)).toBeNull();
    expect(existsSync(tmp) || existsSync(`${tmp}.json`)).toBe(false);
    expect(f.db.select().from(media).all()).toHaveLength(0);
    expect(f.db.select().from(mediaFile).all()).toHaveLength(0);
    expect(f.db.select().from(job).all()).toHaveLength(0);
    expect((await f.req("GET", `/api/public/media/${m.pid}`)).status).toBe(404);
    expect((await f.admin("DELETE", `/api/media/${m.id}`)).status).toBe(404);
  });

  it("DELETE: Fehler im Storage lässt Zeilen stehen (wiederholbar)", async () => {
    const f = await fixture();
    const m = await f.add();
    const orig = f.storage.delete;
    f.storage.delete = async () => {
      throw new Error("boom");
    };
    expect((await f.admin("DELETE", `/api/media/${m.id}`)).status).toBe(500);
    expect(f.db.select().from(media).all()).toHaveLength(1);
    f.storage.delete = orig;
    expect((await f.admin("DELETE", `/api/media/${m.id}`)).status).toBe(204);
  });

  it("DELETE: Variante, die der Worker zwischen Lesen und Löschen ergänzt, bleibt nicht als Waise zurück", async () => {
    const f = await fixture();
    const m = await f.add({}, ["web"]);
    const late = storageKey(m.id, "thumb", "bin");
    await f.storage.put(late, Readable.from(["abc"]), 3);
    const orig = f.storage.delete;
    let finished = false;
    f.storage.delete = async (key) => {
      await orig(key);
      if (finished) return;
      finished = true;
      f.db // Worker-Abschluss mitten im Löschen
        .insert(mediaFile)
        .values({
          id: crypto.randomUUID(),
          ownerId: f.ownerId,
          mediaId: m.id,
          variant: "thumb",
          storageKey: late,
          mime: "x/y",
          sizeBytes: 3,
        })
        .run();
    };
    expect((await f.admin("DELETE", `/api/media/${m.id}`)).status).toBe(204);
    expect(await f.storage.stat(late)).toBeNull();
    expect(await f.storage.stat(m.keys[0]!)).toBeNull();
  });

  it("Retry: nur failed mit vorhandener Quelle; legt Job an", async () => {
    const f = await fixture();
    const failed = await f.add({ status: "failed", error: "probe" });
    const res = await f.admin("POST", `/api/media/${failed.id}/retry`);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { status: string; error: unknown }).status).toBe("processing");
    expect(f.db.select().from(job).where(eq(job.mediaId, failed.id)).all()).toHaveLength(1);
    expect((await f.admin("POST", `/api/media/${failed.id}/retry`)).status).toBe(409); // nicht mehr failed
    const noSource = await f.add({ status: "failed" }, ["web"]);
    expect((await f.admin("POST", `/api/media/${noSource.id}/retry`)).status).toBe(409);
    const ready = await f.add();
    expect((await f.admin("POST", `/api/media/${ready.id}/retry`)).status).toBe(409);
  });
});
