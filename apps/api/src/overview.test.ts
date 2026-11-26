import { rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mediaFile } from "@hysocial/db";
import { describe, expect, it } from "vitest";
import { fixture } from "./media/test-fixture.ts";
import { WORKER_STALL_MS } from "./overview.ts";
import { env } from "./test-helpers.ts";

type Overview = {
  published: number;
  publishedWeek: number;
  processing: number;
  failed: number;
  storage: { videos: number; images: number; audio: number };
  worker: string;
};

const beat = join(env.DATA_DIR, "worker.heartbeat");

describe("Übersicht", () => {
  it("ohne Session 401", async () => {
    const f = await fixture();
    expect((await f.req("GET", "/api/overview")).status).toBe(401);
  });

  it("zählt veröffentlichte, laufende und fehlgeschlagene Beiträge und den Speicher nach Typ", async () => {
    const f = await fixture();
    writeFileSync(beat, "");
    const now = new Date();
    const old = new Date(now.getTime() - 30 * 86_400_000);
    f.add({ visibility: "public", publishedAt: now });
    f.add({ visibility: "public", publishedAt: old });
    f.add({ visibility: "private" });
    f.add({ status: "processing" });
    f.add({ status: "failed" });
    const video = f.add({ type: "video" });
    f.db
      .insert(mediaFile)
      .values({
        id: crypto.randomUUID(),
        ownerId: f.ownerId,
        mediaId: video,
        variant: "web",
        mime: "video/mp4",
        storageKey: "k/v",
        sizeBytes: 1000,
      })
      .run();
    const o = (await (await f.req("GET", "/api/overview", undefined, true)).json()) as Overview;
    expect(o).toMatchObject({
      published: 2,
      publishedWeek: 1,
      processing: 1,
      failed: 1,
      storage: { videos: 1000, images: 0, audio: 0 },
      worker: "ok",
    });
  });

  it("Hintergrunddienst: alter oder fehlender Herzschlag zeigt einen stehenden Dienst", async () => {
    const f = await fixture();
    const worker = async () =>
      ((await (await f.req("GET", "/api/overview", undefined, true)).json()) as Overview).worker;
    rmSync(beat, { force: true });
    expect(await worker()).toBe("stalled");
    writeFileSync(beat, "");
    expect(await worker()).toBe("ok");
    const old = new Date(Date.now() - WORKER_STALL_MS - 5_000);
    utimesSync(beat, old, old);
    expect(await worker()).toBe("stalled");
  });
});
