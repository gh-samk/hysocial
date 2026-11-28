import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { job, media, mediaFile, openDb } from "@hysocial/db";
import { localStorage } from "@hysocial/storage";
import { describe, expect, it } from "vitest";
import { JobError } from "./errors.ts";
import type { Processor } from "./process/types.ts";
import { MAX_ATTEMPTS } from "./queue.ts";
import { runOne, type Deps } from "./run.ts";
import { seedMedia, T0, tmp } from "./test-helpers.ts";

/** Datei-DB, lokaler Storage und eine Upload-Datei samt .json; der Prozessor ist austauschbar. */
function fixture(proc: Processor) {
  const dir = tmp();
  const db = openDb(join(dir, "w.db"));
  const d: Deps = {
    db,
    storage: localStorage(join(dir, "media")),
    uploadDir: join(dir, "uploads"),
    workDir: join(dir, "work"),
    process: proc,
  };
  const m = seedMedia(db);
  const upload = async () => {
    const { mkdirSync } = await import("node:fs");
    mkdirSync(d.uploadDir, { recursive: true });
    writeFileSync(join(d.uploadDir, m.id), "original-bytes");
    writeFileSync(join(d.uploadDir, `${m.id}.json`), "{}");
  };
  const state = () => ({
    media: db.select().from(media).where(eq(media.id, m.id)).get()!,
    job: db.select().from(job).where(eq(job.id, m.jobId)).get()!,
    files: db.select().from(mediaFile).where(eq(mediaFile.mediaId, m.id)).all(),
  });
  const gone = () =>
    !existsSync(join(d.uploadDir, m.id)) && !existsSync(join(d.uploadDir, `${m.id}.json`));
  return { d, m, upload, state, gone };
}

const dummy: Processor = async (_m, _input, work) => {
  const path = join(work, "web.mp4");
  writeFileSync(path, "web-bytes");
  return {
    width: 640,
    height: 360,
    durationMs: 5000,
    original: { ext: "mp4", mime: "video/mp4" },
    files: [{ variant: "web", path, ext: "mp4", mime: "video/mp4", width: 640, height: 360 }],
  };
};
const fails =
  (e: Error): Processor =>
  async () => {
    throw e;
  };
const ac = () => new AbortController().signal;

describe("runOne", () => {
  it("ohne Job: false", async () => {
    const f = fixture(dummy);
    f.d.db.delete(job).run();
    expect(await runOne(f.d, ac())).toBe(false);
  });

  it("ready trägt ein öffentliches Medium in den Suchindex ein, ein privates nicht", async () => {
    for (const [visibility, hits] of [
      ["public", 1],
      ["private", 0],
    ] as const) {
      const f = fixture(dummy);
      f.d.db.update(media).set({ visibility, title: "Suchbar" }).where(eq(media.id, f.m.id)).run();
      await f.upload();
      await runOne(f.d, ac());
      expect(
        f.d.db.$client
          .prepare("select count(*) c from search_idx where search_idx match '\"suchbar\"'")
          .get(),
      ).toEqual({ c: hits });
    }
  });

  it("Dummy-Prozessor gegen Datei-DB: ready, Dateien im Storage, tmp-Upload samt .json weg", async () => {
    const f = fixture(dummy);
    await f.upload();
    expect(await runOne(f.d, ac())).toBe(true);
    const s = f.state();
    expect(s.media).toMatchObject({
      status: "ready",
      error: null,
      width: 640,
      height: 360,
      durationMs: 5000,
    });
    expect(s.job.status).toBe("done");
    expect(s.media.publishedAt).toBeInstanceOf(Date); // H1: beim Übergang nach ready gesetzt
    expect(s.files.map((x) => x.variant).sort()).toEqual(["original", "web"]);
    for (const x of s.files)
      expect(await f.d.storage.stat(x.storageKey)).toMatchObject({ size: x.sizeBytes });
    expect(f.gone()).toBe(true);
    expect(readdirSync(f.d.workDir)).toEqual([]);
  });

  it("Typ aus dem Inhalt ersetzt den Client-Typ (Hochformat = Reel); ohne Angabe bleibt er", async () => {
    const reel = fixture(async (m, i, w, s) => ({ ...(await dummy(m, i, w, s)), type: "reel" }));
    await reel.upload();
    await runOne(reel.d, ac());
    expect(reel.state().media.type).toBe("reel"); // seedMedia legt "video" an

    const keep = fixture(dummy);
    await keep.upload();
    await runOne(keep.d, ac());
    expect(keep.state().media.type).toBe("video");
  });

  it("permanenter Fehler: failed mit Code, Original gelöscht, nichts im Storage", async () => {
    const f = fixture(fails(new JobError("type_mismatch", true)));
    await f.upload();
    await runOne(f.d, ac());
    const s = f.state();
    expect(s.media).toMatchObject({ status: "failed", error: "type_mismatch" });
    expect(s.job.status).toBe("failed");
    expect(s.files).toHaveLength(0);
    expect(f.gone()).toBe(true);
  });

  it("fehlende Quelldatei: failed source_missing", async () => {
    const f = fixture(dummy);
    await runOne(f.d, ac());
    expect(f.state().media).toMatchObject({ status: "failed", error: "source_missing" });
  });

  it("unerwarteter Fehler: Wiederholung mit Wartezeit, nach 3 Versuchen failed, Original bleibt für 'Wiederholen'", async () => {
    const f = fixture(fails(new Error("boom")));
    await f.upload();
    let t = T0.getTime();
    const clock = () => new Date(t);
    for (let i = 1; i <= MAX_ATTEMPTS; i++) {
      expect(await runOne(f.d, ac(), clock)).toBe(true);
      expect(f.state().job.attempts).toBe(i);
      expect(await runOne(f.d, ac(), clock)).toBe(false); // Backoff: noch nicht fällig
      t += 10 * 60_000;
    }
    expect(f.state().media).toMatchObject({ status: "failed", error: "internal" });
    expect(f.gone()).toBe(false);
  });

  it("SIGTERM mitten im Job: Job zurück in die Queue, Versuch nicht verbraucht, Status unverändert", async () => {
    const ctl = new AbortController();
    const f = fixture(async () => {
      ctl.abort();
      throw new Error("aborted");
    });
    await f.upload();
    await runOne(f.d, ctl.signal);
    expect(f.state().job).toMatchObject({ status: "queued", attempts: 0 });
    expect(f.state().media.status).toBe("processing");
    expect(f.gone()).toBe(false);
  });

  it("während der Verarbeitung gelöschtes Medium: abgelegte Dateien werden wieder entfernt", async () => {
    const f = fixture(async (m, input, work, signal) => {
      f.d.db.delete(media).where(eq(media.id, m.id)).run();
      return dummy(m, input, work, signal);
    });
    await f.upload();
    await runOne(f.d, ac());
    expect(await f.d.storage.stat(`media/${f.m.id}/web.mp4`)).toBeNull();
    expect(await f.d.storage.stat(`media/${f.m.id}/original.mp4`)).toBeNull();
  });

  it("Medium nicht mehr in processing: Job wird ohne Verarbeitung abgeschlossen", async () => {
    const f = fixture(fails(new Error("darf nicht laufen")));
    f.d.db.update(media).set({ status: "ready" }).where(eq(media.id, f.m.id)).run();
    await runOne(f.d, ac());
    expect(f.state().job.status).toBe("done");
  });

  it("eigenes Titelbild: Retry überschreibt poster und thumb nicht, auto ersetzt das poster", async () => {
    const withPoster: Processor = async (m, input, work, signal) => {
      const out = await dummy(m, input, work, signal);
      const path = join(work, "poster.jpg");
      writeFileSync(path, "auto-poster");
      return {
        ...out,
        files: [
          ...out.files,
          { variant: "poster", path, ext: "jpg", mime: "image/jpeg", width: 1, height: 1 },
        ],
      };
    };
    for (const source of ["custom", "auto"] as const) {
      const f = fixture(withPoster);
      f.d.db.update(media).set({ posterSource: source }).where(eq(media.id, f.m.id)).run();
      const own = Buffer.from("eigenes-bild");
      for (const [variant, ext] of [
        ["poster", "jpg"],
        ["thumb", "webp"],
      ] as const) {
        const key = `media/${f.m.id}/${variant}.${ext}`;
        await f.d.storage.put(key, Readable.from(own), own.length);
        f.d.db
          .insert(mediaFile)
          .values({
            id: randomUUID(),
            ownerId: f.m.ownerId,
            mediaId: f.m.id,
            variant,
            storageKey: key,
            mime: "image/x",
            sizeBytes: own.length,
          })
          .run();
      }
      await f.upload();
      await runOne(f.d, ac());
      const variants = f
        .state()
        .files.map((x) => x.variant)
        .sort();
      const poster = f.state().files.find((x) => x.variant === "poster")!;
      expect(f.state().media.status).toBe("ready");
      if (source === "custom") {
        expect(variants).toEqual(["original", "poster", "thumb", "web"]);
        expect(poster.sizeBytes).toBe(own.length); // Zeile und Datei bleiben
        const got = await f.d.storage.get(poster.storageKey);
        expect((await buffer(got!.stream)).toString()).toBe("eigenes-bild");
      } else {
        // auto: das Worker-Poster ersetzt das alte; thumb gehört nicht zum Worker und ist weg
        expect(variants).toEqual(["original", "poster", "web"]);
        expect(poster.sizeBytes).toBe("auto-poster".length);
      }
    }
  });
});
