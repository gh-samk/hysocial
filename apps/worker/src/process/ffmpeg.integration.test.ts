import { spawnSync } from "node:child_process";
import { existsSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { tmp } from "../test-helpers.ts";
import { processMedia } from "./index.ts";
import { parseProbe, probeFile } from "./probe.ts";
import { run } from "../ffmpeg.ts";

const ffmpegVorhanden = ["ffmpeg", "ffprobe"].every((b) => spawnSync(b, ["-version"]).status === 0);
const sig = new AbortController().signal;

describe.skipIf(!ffmpegVorhanden)("ffmpeg-Integration", () => {
  const gen = async (dir: string, name: string, args: string[]) => {
    const f = join(dir, name);
    await run("ffmpeg", ["-nostdin", "-v", "error", ...args, f], { timeoutMs: 60_000 });
    return f;
  };
  const lavfi = (src: string) => ["-f", "lavfi", "-i", src];

  it("Video (5 s, mkv) ergibt web.mp4 H.264/AAC + poster.jpg", async () => {
    const dir = tmp();
    const input = await gen(dir, "in.mkv", [
      ...lavfi("testsrc=size=1280x720:rate=25:duration=5"),
      ...lavfi("sine=frequency=440:duration=5"),
      "-c:v",
      "libx264",
      "-c:a",
      "aac",
      "-shortest",
    ]);
    const r = await processMedia({ id: "x", type: "video" }, input, dir, sig);
    expect(r).toMatchObject({ width: 1280, height: 720, original: { ext: "mkv" } });
    expect(r.durationMs).toBeGreaterThan(4500);
    expect(r.files.map((f) => f.variant)).toEqual(["web", "poster"]);
    for (const f of r.files) expect(statSync(f.path).size).toBeGreaterThan(0);
    const web = await probeFile(r.files[0]!.path, sig);
    expect(web).toMatchObject({ kind: "video", width: 1280, height: 720 });
    expect(web.audio).not.toBeNull();
  }, 60_000);

  it("Reel quer 4K wird auf 1920x1080 begrenzt", async () => {
    const dir = tmp();
    const input = await gen(dir, "in.mp4", [
      ...lavfi("color=c=blue:size=3840x2160:rate=5:duration=1"),
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
    ]);
    const r = await processMedia({ id: "x", type: "reel" }, input, dir, sig);
    expect(r.type).toBe("video"); // Querformat: der Server korrigiert den Client-Typ
    expect(await probeFile(r.files[0]!.path, sig)).toMatchObject({ width: 1920, height: 1080 });
  }, 60_000);

  it("Podcast (mp3 mit Cover) ergibt m4a + cover.jpg + feed.jpg", async () => {
    const dir = tmp();
    const cover = await gen(dir, "c.png", [...lavfi("color=c=red:size=600x600"), "-frames:v", "1"]);
    const input = await gen(dir, "in.mp3", [
      ...lavfi("sine=frequency=300:duration=3"),
      "-i",
      cover,
      "-map",
      "0:a",
      "-map",
      "1:v",
      "-c:a",
      "libmp3lame",
      "-c:v",
      "copy",
      "-disposition:v",
      "attached_pic",
    ]);
    const r = await processMedia({ id: "x", type: "podcast" }, input, dir, sig);
    expect(r.files.map((f) => f.variant)).toEqual(["web", "cover", "feed"]);
    expect(await probeFile(r.files[0]!.path, sig)).toMatchObject({
      kind: "audio",
      original: { ext: "m4a" },
    });
    expect(existsSync(r.files[1]!.path)).toBe(true);
    expect(await sharp(r.files[2]!.path).metadata()).toMatchObject({
      format: "jpeg",
      width: 600,
      height: 600,
    });
  }, 60_000);

  it("lehnt kaputte und artfremde Dateien ab", async () => {
    const dir = tmp();
    const junk = join(dir, "junk");
    writeFileSync(junk, Buffer.alloc(4096, 7));
    await expect(processMedia({ id: "x", type: "video" }, junk, dir, sig)).rejects.toMatchObject({
      permanent: true,
    });

    const audio = await gen(dir, "a.mp3", [...lavfi("sine=duration=1"), "-c:a", "libmp3lame"]);
    await expect(processMedia({ id: "x", type: "video" }, audio, dir, sig)).rejects.toMatchObject({
      code: "type_mismatch",
    });

    const hls = join(dir, "list.m3u8");
    writeFileSync(hls, "#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\n#EXT-X-ENDLIST\n");
    await expect(processMedia({ id: "x", type: "video" }, hls, dir, sig)).rejects.toMatchObject({
      permanent: true,
    });
  }, 60_000);

  it("parseProbe verarbeitet echte ffprobe-Ausgabe", async () => {
    const dir = tmp();
    const input = await gen(dir, "in.mp4", [
      ...lavfi("testsrc=size=320x240:rate=5:duration=1"),
      "-c:v",
      "libx264",
    ]);
    const { stdout } = await run(
      "ffprobe",
      ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", input],
      { timeoutMs: 10_000 },
    );
    expect(parseProbe(JSON.parse(stdout))).toMatchObject({
      kind: "video",
      width: 320,
      height: 240,
    });
  });
});
