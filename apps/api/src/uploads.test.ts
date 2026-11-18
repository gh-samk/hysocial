import { readdirSync, readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { job, media } from "@hysocial/db";
import { describe, expect, it } from "vitest";
import { createOwner, env, ORIGIN, setup } from "./test-helpers.ts";
import { uploadDir } from "./uploads.ts";

const b64 = (s: string) => Buffer.from(s).toString("base64");
const meta = (type: string | null, filename: string | null = "clip.mp4") =>
  [type !== null && `type ${b64(type)}`, filename !== null && `filename ${b64(filename)}`]
    .filter(Boolean)
    .join(",");

async function fixture() {
  const t = setup();
  const o = await createOwner(t);
  const tus = (
    path: string,
    method: string,
    headers: Record<string, string> = {},
    body?: BodyInit,
  ) =>
    t.app.request(path, {
      method,
      headers: {
        origin: ORIGIN,
        cookie: o.cookie,
        "x-csrf-token": o.csrf,
        "tus-resumable": "1.0.0",
        ...headers,
      },
      body,
    });
  const create = (length: number, metadata = meta("video")) =>
    tus("/api/uploads", "POST", { "upload-length": String(length), "upload-metadata": metadata });
  const patch = (path: string, offset: number, data: string) =>
    tus(
      path,
      "PATCH",
      { "upload-offset": String(offset), "content-type": "application/offset+octet-stream" },
      data,
    );
  return { ...t, o, tus, create, patch };
}
const pathOf = (res: Response) => new URL(res.headers.get("location")!).pathname;

describe("/api/uploads (tus)", () => {
  it("ohne Session 401, ohne CSRF-Token 403, fremder Origin 403", async () => {
    const f = await fixture();
    const base = {
      "tus-resumable": "1.0.0",
      "upload-length": "5",
      "upload-metadata": meta("video"),
    };
    expect(
      (
        await f.app.request("/api/uploads", {
          method: "POST",
          headers: { origin: ORIGIN, ...base },
        })
      ).status,
    ).toBe(401);
    const noCsrf = await f.app.request("/api/uploads", {
      method: "POST",
      headers: { origin: ORIGIN, cookie: f.o.cookie, ...base },
    });
    expect(noCsrf.status).toBe(403);
    const badOrigin = await f.tus("/api/uploads", "POST", {
      origin: "https://evil.example",
      ...base,
    });
    expect(badOrigin.status).toBe(403);
    expect(f.db.select().from(media).all()).toHaveLength(0);
  });

  it("ungültige Metadaten ergeben 400 und legen nichts an", async () => {
    const f = await fixture();
    const before = readdirSync(uploadDir(env)).length;
    for (const m of [
      meta("audio"),
      meta(null),
      meta("video", null),
      meta("video", "x".repeat(256)),
      "",
    ])
      expect((await f.create(5, m)).status, m).toBe(400);
    expect((await f.create(0)).status).toBe(400);
    expect(f.db.select().from(media).all()).toHaveLength(0);
    expect(readdirSync(uploadDir(env))).toHaveLength(before);
  });

  it("Upload-Length über MAX_UPLOAD_MB wird abgelehnt", async () => {
    const f = await fixture();
    expect((await f.create(1024 * 1024 + 1)).status).toBe(413);
    expect(f.db.select().from(media).all()).toHaveLength(0);
  });

  it("legt serverseitige ID, Zeile (uploading, private) und Location aus APP_URL an", async () => {
    const f = await fixture();
    const res = await f.create(10, meta("reel", "../../etc/Urlaub 1.mp4"));
    expect(res.status).toBe(201);
    const loc = res.headers.get("location")!;
    expect(loc).toMatch(new RegExp(`^${ORIGIN}/api/uploads/[0-9a-f-]{36}$`));
    const row = f.db.select().from(media).get()!;
    expect(loc.endsWith(row.id)).toBe(true);
    expect(row).toMatchObject({
      type: "reel",
      status: "uploading",
      visibility: "private",
      sizeBytes: 10,
    });
    expect(row.title).toBe("etcUrlaub 1"); // nur Anzeige, nie Pfad; Trennzeichen und führende Punkte entfernt
    expect(row.publicId).toMatch(/^[a-z2-7]{16}$/);
  });

  it("Titel aus dem Dateinamen enthält weder Pfadtrennzeichen noch Steuerzeichen", async () => {
    const f = await fixture();
    expect((await f.create(5, meta("image", "../../etc/passwd.jpg"))).status).toBe(201);
    expect((await f.create(5, meta("image", "..\\win\\a\u0007b.png"))).status).toBe(201);
    const titles = f.db
      .select()
      .from(media)
      .all()
      .map((m) => m.title);
    expect(titles).toContain("etcpasswd");
    expect(titles).toContain("winab");
    for (const t of titles)
      expect(["/", "\\", "\u0007"].some((c) => t.includes(c)) || t.startsWith(".")).toBe(false);
  });

  it("Fortsetzen: Teil-Upload, HEAD, Rest-PATCH ergibt vollständige Datei; danach processing + Job", async () => {
    const f = await fixture();
    const path = pathOf(await f.create(10));
    expect((await f.patch(path, 0, "01234")).status).toBe(204);
    const head = await f.tus(path, "HEAD");
    expect(head.headers.get("upload-offset")).toBe("5");
    expect(f.db.select().from(media).get()!.status).toBe("uploading");
    expect(f.db.select().from(job).all()).toHaveLength(0);

    expect((await f.patch(path, 5, "56789")).status).toBe(204);
    const row = f.db.select().from(media).get()!;
    expect(readFileSync(`${uploadDir(env)}/${row.id}`, "utf8")).toBe("0123456789");
    expect(row.status).toBe("processing");
    const jobs = f.db.select().from(job).all();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({
      mediaId: row.id,
      kind: "process",
      status: "queued",
      attempts: 0,
    });

    // fertige Uploads lassen sich weder ergänzen noch löschen noch per GET herausgeben
    expect((await f.patch(path, 10, "x")).status).toBe(404);
    expect((await f.tus(path, "DELETE")).status).toBe(404);
    expect((await f.tus(path, "GET")).status).toBe(404);
    expect(f.db.select().from(media).where(eq(media.id, row.id)).get()).toBeDefined();
  });

  it("IDs kommen nur vom Server: Pfadtricks und fremde IDs ergeben 404", async () => {
    const f = await fixture();
    for (const p of [
      "/api/uploads/..%2F..%2Fetc%2Fpasswd",
      "/api/uploads/%2e%2e",
      "/api/uploads/..%5Cx",
      "/api/uploads/eigene-id",
      `/api/uploads/${crypto.randomUUID()}`,
    ]) {
      expect((await f.tus(p, "HEAD")).status, p).toBe(404);
      expect((await f.patch(p, 0, "x")).status, p).toBe(404);
      expect((await f.tus(p, "DELETE")).status, p).toBe(404);
    }
  });

  it("DELETE bricht ab und räumt Datei und Zeile auf", async () => {
    const f = await fixture();
    const path = pathOf(await f.create(10));
    await f.patch(path, 0, "01234");
    const id = f.db.select().from(media).get()!.id;
    expect((await f.tus(path, "DELETE")).status).toBe(204);
    expect(f.db.select().from(media).all()).toHaveLength(0);
    expect(readdirSync(uploadDir(env)).filter((n) => n.startsWith(id))).toEqual([]);
  });

  it("im Upload-Verzeichnis liegen nur UUID-Dateien (kein Name aus Nutzereingabe)", async () => {
    const f = await fixture();
    await f.create(5, meta("image", "..%2Fevil.jpg"));
    for (const n of readdirSync(uploadDir(env)))
      expect(n).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.json)?$/);
  });

  it("zu großer Body wird auf der Upload-Route begrenzt, andere Routen behalten 64 KB", async () => {
    const f = await fixture();
    const path = pathOf(await f.create(10));
    const big = "x".repeat(1024 * 1024 + 1);
    expect((await f.patch(path, 0, big)).status).toBe(413);
    const other = await f.call("POST", "/api/setup", { x: "y".repeat(70 * 1024) });
    expect(other.status).toBe(413);
  });
});
