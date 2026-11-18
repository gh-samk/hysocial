import { describe, expect, it } from "vitest";
import { buildAudioArgs, buildCoverArgs } from "./audio.ts";
import type { Probe } from "./probe.ts";
import { buildPosterArgs, buildVideoArgs } from "./video.ts";

const base: Probe = {
  kind: "video",
  durationMs: 5000,
  width: 3840,
  height: 2160,
  video: 0,
  audio: 1,
  cover: null,
  original: { ext: "mp4", mime: "video/mp4" },
};
const IN = "/data/tmp/uploads/in";
const OUT = "/data/tmp/work/job-1/out";

describe("ffmpeg-Argumente", () => {
  it("Video quer 4K, mit Audio", () =>
    expect(buildVideoArgs(base, IN, OUT)).toMatchInlineSnapshot(`
    [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-protocol_whitelist",
      "file",
      "-i",
      "/data/tmp/uploads/in",
      "-map",
      "0:0",
      "-map",
      "0:1",
      "-vf",
      "scale=1920:1080",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "23",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      "-map_metadata",
      "-1",
      "-map_chapters",
      "-1",
      "-sn",
      "-dn",
      "-movflags",
      "+faststart",
      "/data/tmp/work/job-1/out",
    ]
  `));
  it("Reel hochkant, ohne Audio, kleiner als 1080p", () =>
    expect(buildVideoArgs({ ...base, width: 720, height: 1280, audio: null }, IN, OUT))
      .toMatchInlineSnapshot(`
      [
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-protocol_whitelist",
        "file",
        "-i",
        "/data/tmp/uploads/in",
        "-map",
        "0:0",
        "-vf",
        "scale=720:1280",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "23",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-map_metadata",
        "-1",
        "-map_chapters",
        "-1",
        "-sn",
        "-dn",
        "-movflags",
        "+faststart",
        "/data/tmp/work/job-1/out",
      ]
    `));
  it("Poster", () =>
    expect(buildPosterArgs(base, IN, OUT)).toMatchInlineSnapshot(`
    [
      "-nostdin",
      "-hide_banner",
      "-loglevel",
      "error",
      "-protocol_whitelist",
      "file",
      "-ss",
      "1.000",
      "-i",
      "/data/tmp/uploads/in",
      "-map",
      "0:0",
      "-frames:v",
      "1",
      "-vf",
      "scale=1280:720",
      "-q:v",
      "3",
      "/data/tmp/work/job-1/out",
    ]
  `));
  it("Poster bei kurzem Clip sucht in der Mitte", () => {
    expect(buildPosterArgs({ ...base, durationMs: 400 }, IN, OUT)).toContain("0.200");
  });
  it("Podcast und Cover", () => {
    const a: Probe = {
      ...base,
      kind: "audio",
      width: 0,
      height: 0,
      video: null,
      audio: 0,
      cover: { index: 1, width: 3000, height: 3000 },
    };
    expect(buildAudioArgs(a, IN, OUT)).toMatchInlineSnapshot(`
      [
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-protocol_whitelist",
        "file",
        "-i",
        "/data/tmp/uploads/in",
        "-map",
        "0:0",
        "-c:a",
        "aac",
        "-b:a",
        "128k",
        "-map_metadata",
        "-1",
        "-map_chapters",
        "-1",
        "-vn",
        "-sn",
        "-dn",
        "-movflags",
        "+faststart",
        "/data/tmp/work/job-1/out",
      ]
    `);
    expect(buildCoverArgs(a, IN, OUT)).toMatchInlineSnapshot(`
      [
        "-nostdin",
        "-hide_banner",
        "-loglevel",
        "error",
        "-protocol_whitelist",
        "file",
        "-i",
        "/data/tmp/uploads/in",
        "-map",
        "0:1",
        "-frames:v",
        "1",
        "-vf",
        "scale=1200:1200",
        "-q:v",
        "3",
        "/data/tmp/work/job-1/out",
      ]
    `);
    // Variante feed: Box 1500, Cover von 2000 px wird verkleinert, ein kleineres nie vergrößert.
    expect(
      buildCoverArgs({ ...a, cover: { index: 1, width: 2000, height: 1000 } }, IN, OUT, 1500),
    ).toContain("scale=1500:750");
    expect(
      buildCoverArgs({ ...a, cover: { index: 1, width: 600, height: 600 } }, IN, OUT, 1500),
    ).toContain("scale=600:600");
  });
  it("Eingabe nie als Option lesbar: Pfade stehen nur hinter -i bzw. am Ende, alle absolut", () => {
    for (const args of [buildVideoArgs(base, IN, OUT), buildPosterArgs(base, IN, OUT)]) {
      expect(args[args.indexOf("-i") + 1]).toBe(IN);
      expect(args.at(-1)).toBe(OUT);
    }
  });
});
