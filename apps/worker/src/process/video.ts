import { join } from "node:path";
import { FFMPEG_BASE, run } from "../ffmpeg.ts";
import type { Processed } from "./types.ts";
import { fit, type Probe } from "./probe.ts";

/** Box nach Ausrichtung: Reels (hochkant) bekommen 1080x1920, nie hochskaliert. */
const box = (p: Probe, long: number, short: number) =>
  p.height > p.width ? fit(p.width, p.height, short, long) : fit(p.width, p.height, long, short);

export function buildVideoArgs(p: Probe, input: string, output: string): string[] {
  const { width, height } = box(p, 1920, 1080);
  return [
    ...FFMPEG_BASE,
    "-i",
    input,
    "-map",
    `0:${p.video}`,
    ...(p.audio === null ? [] : ["-map", `0:${p.audio}`]),
    "-vf",
    `scale=${width}:${height}`,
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
    output,
  ];
}

export function buildPosterArgs(p: Probe, input: string, output: string): string[] {
  const { width, height } = box(p, 1280, 720);
  return [
    ...FFMPEG_BASE,
    "-ss",
    Math.min(1, p.durationMs / 2000).toFixed(3),
    "-i",
    input,
    "-map",
    `0:${p.video}`,
    "-frames:v",
    "1",
    "-vf",
    `scale=${width}:${height}`,
    "-q:v",
    "3",
    output,
  ];
}

/** Großzügig, aber endlich: 4 x Laufzeit, mindestens 10 min, höchstens 6 h. */
const encodeTimeout = (p: Probe) => Math.min(6 * 3_600_000, Math.max(600_000, p.durationMs * 4));

export async function processVideo(
  p: Probe,
  input: string,
  work: string,
  signal: AbortSignal,
): Promise<Processed> {
  const web = join(work, "web.mp4");
  const poster = join(work, "poster.jpg");
  await run("ffmpeg", buildVideoArgs(p, input, web), { timeoutMs: encodeTimeout(p), signal });
  await run("ffmpeg", buildPosterArgs(p, input, poster), { timeoutMs: 120_000, signal });
  return {
    width: p.width,
    height: p.height,
    durationMs: p.durationMs,
    original: p.original,
    type: p.height > p.width ? "reel" : "video",
    files: [
      { variant: "web", path: web, ext: "mp4", mime: "video/mp4", ...box(p, 1920, 1080) },
      { variant: "poster", path: poster, ext: "jpg", mime: "image/jpeg", ...box(p, 1280, 720) },
    ],
  };
}
