import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { Readable } from "node:stream";
import { eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { media, mediaFile, mediaTag, openDb } from "@hysocial/db";
import { localStorage, storageKey } from "@hysocial/storage";
import { exportArchive } from "../../api/src/ops/export.ts";
import { importArchive } from "../../api/src/ops/import.ts";
import { processMedia } from "./process/index.ts";
import { runOne } from "./run.ts";
import { seedOwner, tmp } from "./test-helpers.ts";

const concat = async (it: AsyncIterable<Uint8Array>) => {
  const out: Buffer[] = [];
  for await (const c of it) out.push(Buffer.from(c));
  return Buffer.concat(out);
};

describe("Export -> Import auf zweiter Instanz -> Worker", () => {
  it("Bild wird ready und auffindbar, Textdatei als Bild wird failed (Typ nur aus der Probe)", async () => {
    // Instanz A
    const a = openDb(":memory:");
    const aStorage = localStorage(join(tmp(), "media"));
    const ownerA = seedOwner(a);
    const png = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#369" } })
      .png()
      .toBuffer();
    const add = async (pid: string, title: string, content: Buffer, ext: string) => {
      const id = randomUUID();
      const at = new Date();
      a.insert(media)
        .values({
          id,
          ownerId: ownerA,
          publicId: pid,
          type: "image",
          title,
          visibility: "public",
          status: "ready",
          publishedAt: at,
          createdAt: at,
          updatedAt: at,
        })
        .run();
      const key = storageKey(id, "original", ext);
      await aStorage.put(key, Readable.from([content]), content.length);
      a.insert(mediaFile)
        .values({
          id: randomUUID(),
          ownerId: ownerA,
          mediaId: id,
          variant: "original",
          storageKey: key,
          mime: "image/png",
          sizeBytes: content.length,
        })
        .run();
      a.insert(mediaTag).values({ mediaId: id, ownerId: ownerA, tag: "wald" }).run();
    };
    await add("aaaaaaaaaaaaaaaa", "Waldweg", png, "png");
    await add("bbbbbbbbbbbbbbbb", "Fälschung", Buffer.from("das ist kein bild"), "png");
    const tar = await concat(exportArchive(a, aStorage, "0.0.0"));

    // Instanz B
    const dir = tmp();
    const b = openDb(join(dir, "b.db"));
    const ownerB = seedOwner(b);
    const report = await importArchive(Readable.from([tar]), {
      db: b,
      ownerId: ownerB,
      dataDir: dir,
      maxFileBytes: 1 << 24,
      maxTotalBytes: 1 << 26,
      applySettings: false,
    });
    expect(report.media).toBe(2);
    const d = {
      db: b,
      storage: localStorage(join(dir, "media")),
      uploadDir: join(dir, "tmp", "uploads"),
      workDir: join(dir, "tmp", "work"),
      process: processMedia,
    };
    const signal = new AbortController().signal;
    while (await runOne(d, signal)) {
      // bis die Queue leer ist
    }
    const ok = b.select().from(media).where(eq(media.publicId, "aaaaaaaaaaaaaaaa")).get()!;
    const fake = b.select().from(media).where(eq(media.publicId, "bbbbbbbbbbbbbbbb")).get()!;
    expect(ok.status).toBe("ready");
    expect(ok.publishedAt).not.toBeNull();
    expect(
      b
        .select()
        .from(mediaFile)
        .where(eq(mediaFile.mediaId, ok.id))
        .all()
        .map((f) => f.variant),
    ).toContain("original");
    expect(fake.status).toBe("failed");
    const hits = b.all<{ media_id: string }>(
      sql`select media_id from search_idx where search_idx match '"waldweg"*'`,
    );
    expect(hits.map((h) => h.media_id)).toEqual([ok.id]);
  });
});
