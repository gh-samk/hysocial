import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { tmp } from "../test-helpers.ts";
import { processImage } from "./image.ts";

const GPS = {
  IFD3: {
    GPSLatitudeRef: "N",
    GPSLatitude: "52/1 30/1 0/1",
    GPSLongitudeRef: "E",
    GPSLongitude: "13/1 24/1 0/1",
  },
};
const jpeg = (w: number, h: number) =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#369" } })
    .withExif(GPS)
    .jpeg()
    .toBuffer();

describe("processImage", () => {
  it("erzeugt thumb 480, display 1600 (WebP) und feed 1500 (JPEG) ohne EXIF/GPS, Maße stimmen", async () => {
    const dir = tmp();
    const input = join(dir, "in");
    await writeFile(input, await jpeg(2400, 1200));
    expect((await sharp(input).metadata()).exif).toBeDefined(); // Vorbedingung: Original trägt GPS

    const r = await processImage(input, dir);
    expect(r).toMatchObject({
      width: 2400,
      height: 1200,
      durationMs: null,
      original: { ext: "jpg", mime: "image/jpeg" },
    });
    const [thumb, display, feed] = r.files;
    expect([thumb?.variant, thumb?.width, thumb?.height]).toEqual(["thumb", 480, 240]);
    expect([display?.variant, display?.width, display?.height]).toEqual(["display", 1600, 800]);
    expect([feed?.variant, feed?.width, feed?.height, feed?.mime]).toEqual([
      "feed",
      1500,
      750,
      "image/jpeg",
    ]);
    for (const f of r.files) {
      const m = await sharp(f.path).metadata();
      expect(m.format).toBe(f.variant === "feed" ? "jpeg" : "webp");
      expect(m.exif).toBeUndefined();
      expect([m.width, m.height]).toEqual([f.width, f.height]);
    }
  });

  it("skaliert kleine Bilder nicht hoch", async () => {
    const dir = tmp();
    const input = join(dir, "in");
    await writeFile(input, await jpeg(300, 200));
    const r = await processImage(input, dir);
    expect(r.files.map((f) => [f.width, f.height])).toEqual([
      [300, 200],
      [300, 200],
      [300, 200],
    ]);
  });

  it("feed ist auch bei transparenter PNG ein JPEG (Hintergrund weiß)", async () => {
    const dir = tmp();
    const input = join(dir, "in");
    await writeFile(
      input,
      await sharp({
        create: { width: 20, height: 20, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
      })
        .png()
        .toBuffer(),
    );
    const feed = (await processImage(input, dir)).files.find((f) => f.variant === "feed")!;
    const { data, info } = await sharp(feed.path).raw().toBuffer({ resolveWithObject: true });
    expect(info.channels).toBe(3);
    expect([...data.subarray(0, 3)]).toEqual([255, 255, 255]);
  });

  it("Orientierung: Anzeigemaße des Originals sind gedreht", async () => {
    const dir = tmp();
    const input = join(dir, "in");
    await writeFile(
      input,
      await sharp({ create: { width: 400, height: 200, channels: 3, background: "#fff" } })
        .jpeg()
        .withMetadata({ orientation: 6 })
        .toBuffer(),
    );
    const r = await processImage(input, dir);
    expect([r.width, r.height]).toEqual([200, 400]);
  });

  it("lehnt Fremdes ab: Text, SVG, abgeschnittene Datei (permanent)", async () => {
    const dir = tmp();
    const cases: [string, Buffer | string][] = [
      ["text", "kein Bild"],
      [
        "svg",
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>',
      ],
      ["cut", (await jpeg(800, 800)).subarray(0, 300)],
    ];
    for (const [name, data] of cases) {
      const f = join(dir, name);
      await writeFile(f, data);
      await expect(processImage(f, dir)).rejects.toMatchObject({
        code: "not_image",
        permanent: true,
      });
    }
  });
});
