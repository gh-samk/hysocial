import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { media, mediaFile, owner } from "@hysocial/db";
import { storageKey } from "@hysocial/storage";
import { run } from "../../../worker/src/ffmpeg.ts";
import { ORIGIN } from "../test-helpers.ts";
import { fixture } from "./test-fixture.ts";

const png = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#c33" } })
    .png()
    .toBuffer();

async function setup() {
  const f = await fixture();
  const put = (
    id: string,
    body: Buffer | Uint8Array | string,
    o: { csrf?: boolean; auth?: boolean } = {},
  ) =>
    f.app.request(`/api/media/${id}/poster`, {
      method: "PUT",
      headers: {
        origin: ORIGIN,
        ...(o.auth === false ? {} : { cookie: f.cookie }),
        ...(o.auth === false || o.csrf === false ? {} : { "x-csrf-token": f.csrf }),
      },
      body: body as BodyInit,
    });
  /** Ein fertiges Video mit automatischem poster.jpg (wie vom Worker). */
  const addVideo = async (type: "video" | "reel" = "video") => {
    const id = f.add({ type, visibility: "public" });
    const old = await sharp({ create: { width: 64, height: 36, channels: 3, background: "#00f" } })
      .jpeg()
      .toBuffer();
    const key = storageKey(id, "poster", "jpg");
    await f.storage.put(key, Readable.from(old), old.length);
    f.db
      .insert(mediaFile)
      .values({
        id: crypto.randomUUID(),
        ownerId: f.ownerId,
        mediaId: id,
        variant: "poster",
        storageKey: key,
        mime: "image/jpeg",
        sizeBytes: old.length,
      })
      .run();
    return id;
  };
  const file = async (id: string, variant: string) => {
    const row = f.db
      .select()
      .from(mediaFile)
      .all()
      .find((x) => x.mediaId === id && x.variant === variant);
    if (!row) return null;
    const got = await f.storage.get(row.storageKey);
    return { row, bytes: await buffer(got!.stream) };
  };
  return { ...f, put, addVideo, file };
}

describe("PUT /api/media/:id/poster", () => {
  it("Video: eigenes Bild wird zu poster 1280x720 (JPEG) und thumb 480x270 (WebP), altes ersetzt", async () => {
    const f = await setup();
    const id = await f.addVideo();
    const res = await f.put(id, await png(1920, 1080));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { posterSource: string; ratioMismatch: boolean };
    expect(body).toMatchObject({ posterSource: "custom", ratioMismatch: false });
    const poster = await f.file(id, "poster");
    const thumb = await f.file(id, "thumb");
    expect(await sharp(poster!.bytes).metadata()).toMatchObject({
      format: "jpeg",
      width: 1280,
      height: 720,
    });
    expect(await sharp(thumb!.bytes).metadata()).toMatchObject({
      format: "webp",
      width: 480,
      height: 270,
    });
    expect(poster!.row).toMatchObject({ mime: "image/jpeg", width: 1280, height: 720 });
    expect(
      f.db
        .select()
        .from(mediaFile)
        .all()
        .filter((x) => x.variant === "poster"),
    ).toHaveLength(1);
    expect(f.db.select().from(media).where(eq(media.id, id)).get()!.posterSource).toBe("custom");
  });

  it("Reel: 9:16 (720x1280, thumb 270x480); abweichendes Verhältnis wird mittig zugeschnitten und gemeldet", async () => {
    const f = await setup();
    const id = await f.addVideo("reel");
    const body = (await (await f.put(id, await png(1000, 1000))).json()) as {
      ratioMismatch: boolean;
    };
    expect(body.ratioMismatch).toBe(true);
    expect(await sharp((await f.file(id, "poster"))!.bytes).metadata()).toMatchObject({
      width: 720,
      height: 1280,
    });
    expect(await sharp((await f.file(id, "thumb"))!.bytes).metadata()).toMatchObject({
      width: 270,
      height: 480,
    });
  });

  it("zu klein (Video unter 640, Reel unter 360 Pixel Breite): 400 too_small, nichts geändert", async () => {
    const f = await setup();
    const v = await f.addVideo();
    const r = await f.addVideo("reel");
    for (const [id, w, h, ok] of [
      [v, 639, 360, false],
      [v, 640, 360, true],
      [r, 359, 640, false],
      [r, 360, 640, true],
    ] as const) {
      const res = await f.put(id, await png(w, h));
      expect(res.status, `${w}x${h}`).toBe(ok ? 200 : 400);
      if (!ok) expect(await res.json()).toEqual({ error: "too_small" });
    }
    const fresh = await f.addVideo();
    await f.put(fresh, await png(100, 100));
    expect(f.db.select().from(media).where(eq(media.id, fresh)).get()!.posterSource).toBe("auto");
    expect(await f.file(fresh, "thumb")).toBeNull();
  });

  it("falsches Format (GIF, SVG, Textdatei, leer): 400 bad_format", async () => {
    const f = await setup();
    const id = await f.addVideo();
    const gif = await sharp({
      create: { width: 800, height: 450, channels: 3, background: "#000" },
    })
      .gif()
      .toBuffer();
    for (const body of [
      gif,
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"/>'),
      Buffer.from("kein Bild"),
      Buffer.alloc(0),
    ]) {
      const res = await f.put(id, body);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: "bad_format" });
    }
  });

  it("über 5 MB: 413 too_large", async () => {
    const f = await setup();
    const id = await f.addVideo();
    const res = await f.put(id, Buffer.alloc(5 * 1024 * 1024 + 1, 1));
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({ error: "too_large" });
  });

  it("ohne Session 401, ohne CSRF 403; Bild, unfertig, fremdes und unbekanntes Medium abgelehnt", async () => {
    const f = await setup();
    const id = await f.addVideo();
    const body = await png(800, 450);
    expect((await f.put(id, body, { auth: false })).status).toBe(401);
    expect((await f.put(id, body, { csrf: false })).status).toBe(403);
    expect((await f.put(f.add({ type: "image" }), body)).status).toBe(400);
    expect((await f.put(f.add({ type: "video", status: "processing" }), body)).status).toBe(409);
    expect((await f.put(crypto.randomUUID(), body)).status).toBe(404);
    expect((await f.put("kein-uuid", body)).status).toBe(404);
    // Medium einer anderen Person (zweiter Besitzer in der Instanz)
    const otherOwner = crypto.randomUUID();
    f.db
      .insert(owner)
      .values({ id: otherOwner, name: "X", email: "x@example.com", createdAt: new Date() })
      .run();
    const foreign = f.add({ type: "video", ownerId: otherOwner });
    expect((await f.put(foreign, body)).status).toBe(404);
    expect(f.db.select().from(media).where(eq(media.id, foreign)).get()!.posterSource).toBe("auto");
  });

  it("GET /api/media/:id und die Liste liefern posterSource; Löschen des Mediums entfernt die Dateien", async () => {
    const f = await setup();
    const id = await f.addVideo();
    await f.put(id, await png(1280, 720));
    const one = (await (await f.req("GET", `/api/media/${id}`, undefined, true)).json()) as {
      posterSource: string;
      files: { variant: string }[];
    };
    expect(one.posterSource).toBe("custom");
    expect(one.files.map((x) => x.variant).sort()).toEqual(["poster", "thumb"]);
    const list = (await (await f.req("GET", "/api/media?type=video", undefined, true)).json()) as {
      items: { id: string; posterSource: string }[];
    };
    expect(list.items.find((i) => i.id === id)!.posterSource).toBe("custom");
    const keys = f.db
      .select()
      .from(mediaFile)
      .all()
      .map((x) => x.storageKey);
    expect((await f.req("DELETE", `/api/media/${id}`, undefined, true)).status).toBe(204);
    for (const k of keys) expect(await f.storage.stat(k)).toBeNull();
  });
});

const ffmpegVorhanden = ["ffmpeg", "ffprobe"].every((b) => spawnSync(b, ["-version"]).status === 0);

describe.skipIf(!ffmpegVorhanden)("Titelbild aus dem Video und Zurücksetzen (ffmpeg)", () => {
  /** Video mit der web-Variante im Storage: 2 s, erst rot, dann blau. */
  async function videoWithWeb() {
    const f = await setup();
    const id = await f.addVideo();
    const dir = mkdtempSync(join(tmpdir(), "hy-pt-"));
    const out = join(dir, "web.mp4");
    await run(
      "ffmpeg",
      [
        "-nostdin",
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "color=c=red:size=640x360:rate=10:duration=1",
        "-f",
        "lavfi",
        "-i",
        "color=c=blue:size=640x360:rate=10:duration=1",
        "-filter_complex",
        "[0][1]concat=n=2:v=1:a=0",
        "-pix_fmt",
        "yuv420p",
        out,
      ],
      { timeoutMs: 60_000 },
    );
    const bytes = readFileSync(out);
    const key = storageKey(id, "web", "mp4");
    await f.storage.put(key, Readable.from(bytes), bytes.length);
    f.db
      .insert(mediaFile)
      .values({
        id: crypto.randomUUID(),
        ownerId: f.ownerId,
        mediaId: id,
        variant: "web",
        storageKey: key,
        mime: "video/mp4",
        sizeBytes: bytes.length,
        width: 640,
        height: 360,
      })
      .run();
    f.db
      .update(media)
      .set({ durationMs: 2000, width: 640, height: 360 })
      .where(eq(media.id, id))
      .run();
    const frame = (t: unknown) => f.req("POST", `/api/media/${id}/poster/frame`, { t }, true);
    return { ...f, id, frame };
  }
  const pixel = async (bytes: Buffer) =>
    (await sharp(bytes).resize(1, 1).raw().toBuffer()).toJSON().data;

  it("frame: Bild bei t wird eigenes Titelbild im Zielformat; t außerhalb des Videos und Unsinn: 400", async () => {
    const v = await videoWithWeb();
    const early = await v.frame(0.2);
    expect(early.status).toBe(200);
    expect(await early.json()).toMatchObject({ posterSource: "custom", ratioMismatch: false });
    const [r1, , b1] = await pixel((await v.file(v.id, "poster"))!.bytes);
    expect(r1!).toBeGreaterThan(b1!); // rot
    expect((await v.frame(1.5)).status).toBe(200);
    const [r2, , b2] = await pixel((await v.file(v.id, "poster"))!.bytes);
    expect(b2!).toBeGreaterThan(r2!); // blau
    expect(await sharp((await v.file(v.id, "thumb"))!.bytes).metadata()).toMatchObject({
      width: 480,
      height: 270,
    });
    for (const t of [2.5, -1, "1", null]) expect((await v.frame(t)).status, String(t)).toBe(400);
  }, 60_000);

  it("DELETE setzt auf automatisch zurück: neues poster und thumb aus dem Video; erneut aufgerufen bleibt es gleich", async () => {
    const v = await videoWithWeb();
    await v.put(v.id, await png(1280, 720));
    expect(await v.file(v.id, "thumb")).not.toBeNull();
    const res = await v.req("DELETE", `/api/media/${v.id}/poster`, undefined, true);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ posterSource: "auto" });
    expect(await sharp((await v.file(v.id, "thumb"))!.bytes).metadata()).toMatchObject({
      format: "webp",
      width: 480,
      height: 270,
    });
    const poster = await v.file(v.id, "poster");
    expect(await sharp(poster!.bytes).metadata()).toMatchObject({
      format: "jpeg",
      width: 640,
      height: 360,
    });
    expect((await v.req("DELETE", `/api/media/${v.id}/poster`, undefined, true)).status).toBe(200);
  }, 60_000);

  it("frame und DELETE ohne web-Variante: 409; fremdes Medium: 404", async () => {
    const f = await setup();
    const id = await f.addVideo();
    f.db.update(media).set({ durationMs: 2000 }).where(eq(media.id, id)).run();
    expect((await f.req("POST", `/api/media/${id}/poster/frame`, { t: 1 }, true)).status).toBe(409);
    f.db.update(media).set({ posterSource: "custom" }).where(eq(media.id, id)).run();
    expect((await f.req("DELETE", `/api/media/${id}/poster`, undefined, true)).status).toBe(409);
    expect(
      (await f.req("POST", `/api/media/${crypto.randomUUID()}/poster/frame`, { t: 1 }, true))
        .status,
    ).toBe(404);
  });
});
