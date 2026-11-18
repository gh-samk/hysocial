import { join } from "node:path";
import { eq } from "drizzle-orm";
import { job, media, openDb } from "@hysocial/db";
import { describe, expect, it } from "vitest";
import { claimNext, LOCK_TIMEOUT_MS, MAX_ATTEMPTS, release, retryOrFail } from "./queue.ts";
import { memoryDb, seedMedia, T0, tmp } from "./test-helpers.ts";

const later = (ms: number) => new Date(T0.getTime() + ms);
const row = (db: ReturnType<typeof memoryDb>, id: string) =>
  db.select().from(job).where(eq(job.id, id)).get()!;

describe("claimNext", () => {
  it("zwei Verbindungen auf derselben Datei: genau einer gewinnt", () => {
    const file = join(tmp(), "q.db");
    const a = openDb(file);
    const b = openDb(file);
    seedMedia(a);
    const results = [claimNext(a, T0), claimNext(b, T0)];
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.find(Boolean)).toMatchObject({ status: "running", attempts: 1 });
  });

  it("nimmt nur fällige Jobs, älteste zuerst", () => {
    const db = memoryDb();
    const future = seedMedia(db, { job: { runAfter: later(60_000) } });
    const old = seedMedia(db, { job: { runAfter: T0 } });
    const newer = seedMedia(db, { job: { runAfter: later(1000) } });
    expect(claimNext(db, later(2000))?.id).toBe(old.jobId);
    expect(claimNext(db, later(2000))?.id).toBe(newer.jobId);
    expect(claimNext(db, later(2000))).toBeNull();
    expect(claimNext(db, later(60_000))?.id).toBe(future.jobId);
  });
});

describe("Timeout", () => {
  it("gibt hängende Jobs nach 10 min frei und zählt den Versuch", () => {
    const db = memoryDb();
    const m = seedMedia(db);
    expect(claimNext(db, T0)?.attempts).toBe(1);
    expect(claimNext(db, later(LOCK_TIMEOUT_MS - 1))).toBeNull();
    expect(claimNext(db, later(LOCK_TIMEOUT_MS))?.attempts).toBe(2);
    expect(row(db, m.jobId).status).toBe("running");
  });

  it("nach MAX_ATTEMPTS endet ein hängender Job als failed samt media", () => {
    const db = memoryDb();
    const m = seedMedia(db, { job: { status: "running", attempts: MAX_ATTEMPTS, lockedAt: T0 } });
    expect(claimNext(db, later(LOCK_TIMEOUT_MS))).toBeNull();
    expect(row(db, m.jobId)).toMatchObject({ status: "failed", error: "timeout" });
    expect(db.select().from(media).where(eq(media.id, m.id)).get()).toMatchObject({
      status: "failed",
      error: "timeout",
    });
  });
});

describe("retryOrFail / release", () => {
  it("transienter Fehler: zurück in die Queue, erst nach run_after erneut", () => {
    const db = memoryDb();
    const m = seedMedia(db);
    const j = claimNext(db, T0)!;
    expect(retryOrFail(db, j, "encode_failed", false, T0)).toBe("retry");
    expect(claimNext(db, later(1000))).toBeNull();
    expect(claimNext(db, later(30_000))?.attempts).toBe(2);
    expect(db.select().from(media).where(eq(media.id, m.id)).get()?.status).toBe("processing");
  });

  it("permanenter Fehler und erschöpfte Versuche setzen media.status=failed mit Code", () => {
    const db = memoryDb();
    const a = seedMedia(db);
    expect(retryOrFail(db, claimNext(db, T0)!, "corrupt", true, T0)).toBe("failed");
    expect(db.select().from(media).where(eq(media.id, a.id)).get()).toMatchObject({
      status: "failed",
      error: "corrupt",
    });

    const b = seedMedia(db, { job: { attempts: MAX_ATTEMPTS - 1 } });
    expect(retryOrFail(db, claimNext(db, T0)!, "encode_failed", false, T0)).toBe("failed");
    expect(db.select().from(media).where(eq(media.id, b.id)).get()?.error).toBe("encode_failed");
  });

  it("release gibt den Versuch zurück", () => {
    const db = memoryDb();
    const m = seedMedia(db);
    release(db, claimNext(db, T0)!.id);
    expect(row(db, m.jobId)).toMatchObject({ status: "queued", attempts: 0, lockedAt: null });
  });
});
