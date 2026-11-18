import { join } from "node:path";
import { FfmpegError, FFMPEG_BASE, run } from "../ffmpeg.ts";
import type { Processed } from "./types.ts";
import { fit, type Probe } from "./probe.ts";

export const buildAudioArgs = (p: Probe, input: string, output: string): string[] => [
  ...FFMPEG_BASE,
  "-i",
  input,
  "-map",
  `0:${p.audio}`,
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
  output,
];

/** Nur mit eingebettetem Cover aufrufen; box = längste Seite (nie hochskaliert). */
export function buildCoverArgs(p: Probe, input: string, output: string, box = 1200): string[] {
  const c = p.cover!;
  const { width, height } = fit(c.width, c.height, box, box);
  return [
    ...FFMPEG_BASE,
    "-i",
    input,
    "-map",
    `0:${c.index}`,
    "-frames:v",
    "1",
    "-vf",
    `scale=${width}:${height}`,
    "-q:v",
    "3",
    output,
  ];
}

const encodeTimeout = (p: Probe) => Math.min(3 * 3_600_000, Math.max(300_000, p.durationMs * 2));

export async function processAudio(
  p: Probe,
  input: string,
  work: string,
  signal: AbortSignal,
): Promise<Processed> {
  const out = join(work, "web.m4a");
  await run("ffmpeg", buildAudioArgs(p, input, out), { timeoutMs: encodeTimeout(p), signal });
  const files: Processed["files"] = [{ variant: "web", path: out, ext: "m4a", mime: "audio/mp4" }];
  if (p.cover) {
    // cover (Seite/Player) und feed (JPEG bis 1500 px für Podcast-Verzeichnisse) aus dem eingebetteten Bild.
    for (const [variant, box] of [
      ["cover", 1200],
      ["feed", 1500],
    ] as const) {
      const path = join(work, `${variant}.jpg`);
      try {
        await run("ffmpeg", buildCoverArgs(p, input, path, box), { timeoutMs: 60_000, signal });
        files.push({ variant, path, ext: "jpg", mime: "image/jpeg" });
      } catch (e) {
        // Das Cover ist optional; nur Abbruch (SIGTERM) zählt als Fehler.
        if (signal.aborted || !(e instanceof FfmpegError)) throw e;
      }
    }
  }
  return { width: null, height: null, durationMs: p.durationMs, original: p.original, files };
}
