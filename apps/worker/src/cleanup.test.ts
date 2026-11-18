import { existsSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { job, media } from "@hysocial/db";
import { describe, expect, it } from "vitest";
import {
  classifyUpload,
  cleanupUploads,
  DISCARD_AFTER_MS,
  FINISH_GRACE_MS,
  removeUpload,
} from "./cleanup.ts";
import { memoryDb, seedMedia, T0, tmp } from "./test-helpers.ts";

const at = (ms: number) => new Date(T0.getTime() + ms);

describe("classifyUpload", () => {
  const u = (size: number | null, file: { size: number; age: number } | null, created = 0) => ({
    sizeBytes: size,
    createdAt: at(created),
    file: file && { size: file.size, mtime: at(file.age) },
  });
  it.each([
    ["vollständig und lange still", u(10, { size: 10, age: 0 }), FINISH_GRACE_MS, "finish"],
    [
      "vollständig, aber gerade erst geschrieben",
      u(10, { size: 10, age: 0 }),
      FINISH_GRACE_MS - 1,
      "keep",
    ],
    ["unvollständig, jung", u(10, { size: 4, age: 0 }), DISCARD_AFTER_MS - 1, "keep"],
    ["unvollständig, älter als 24 h", u(10, { size: 4, age: 0 }), DISCARD_AFTER_MS, "discard"],
    ["ohne Datei, älter als 24 h", u(10, null), DISCARD_AFTER_MS, "discard"],
    ["ohne Datei, jung", u(10, null), 1000, "keep"],
    [
      "aktiv beschrieben zählt als jung",
      u(10, { size: 4, age: DISCARD_AFTER_MS }),
      DISCARD_AFTER_MS + 1000,
      "keep",
    ],
  ])("%s", (_n, state, nowMs, want) => expect(classifyUpload(state, at(nowMs))).toBe(want));
});

describe("cleanupUploads", () => {
  const write = (dir: string, id: string, content: string, ageMs: number) => {
    const f = join(dir, id);
    writeFileSync(f, content);
    writeFileSync(`${f}.json`, "{}");
    utimesSync(f, at(ageMs), at(ageMs));
  };

  it("übernimmt vollständige Uploads, verwirft alte Reste samt .json, lässt junge in Ruhe", async () => {
    const db = memoryDb();
    const dir = tmp();
    const full = seedMedia(db, { status: "uploading", sizeBytes: 4, job: false });
    const stale = seedMedia(db, { status: "uploading", sizeBytes: 100, job: false });
    const fresh = seedMedia(db, {
      status: "uploading",
      sizeBytes: 100,
      createdAt: at(DISCARD_AFTER_MS - 1000),
      job: false,
    });
    write(dir, full.id, "abcd", 0);
    write(dir, stale.id, "ab", 0);
    write(dir, fresh.id, "ab", DISCARD_AFTER_MS - 1000);

    const r = await cleanupUploads(db, dir, at(DISCARD_AFTER_MS + 1));
    expect(r).toEqual({ finished: 1, discarded: 1 });
    expect(db.select().from(media).where(eq(media.id, full.id)).get()?.status).toBe("processing");
    expect(db.select().from(job).where(eq(job.mediaId, full.id)).all()).toHaveLength(1);
    expect(db.select().from(media).where(eq(media.id, stale.id)).get()).toBeUndefined();
    expect(existsSync(join(dir, stale.id))).toBe(false);
    expect(existsSync(join(dir, `${stale.id}.json`))).toBe(false);
    expect(db.select().from(media).where(eq(media.id, fresh.id)).get()?.status).toBe("uploading");
    expect(existsSync(join(dir, fresh.id))).toBe(true);

    // zweiter Lauf legt keinen zweiten Job an
    expect(await cleanupUploads(db, dir, at(DISCARD_AFTER_MS + 2))).toEqual({
      finished: 0,
      discarded: 0,
    });
    expect(db.select().from(job).where(eq(job.mediaId, full.id)).all()).toHaveLength(1);
  });

  it("removeUpload löscht Datei und .json und lehnt Nicht-UUIDs ab", async () => {
    const dir = tmp();
    const id = "123e4567-e89b-42d3-a456-426614174000";
    write(dir, id, "x", 0);
    await removeUpload(dir, id);
    expect(existsSync(join(dir, id)) || existsSync(join(dir, `${id}.json`))).toBe(false);
    await expect(removeUpload(dir, "../x")).rejects.toThrow("invalid_media_id");
  });
});
