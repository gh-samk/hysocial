import type { ProbeKind } from "../../../api/src/media/domain.ts";
import { JobError } from "../errors.ts";
import { INPUT_ARGS, run } from "../ffmpeg.ts";

export type Probe = {
  kind: ProbeKind;
  durationMs: number;
  /** Anzeigemaße (Drehung eingerechnet); 0 bei Audio ohne Cover. */
  width: number;
  height: number;
  video: number | null;
  audio: number | null;
  cover: { index: number; width: number; height: number } | null;
  original: { ext: string; mime: string };
};

/** Nur echte Medien-Container; Playlist-/Skriptformate (hls, concat, sdp, image2 …) fehlen mit Absicht. */
const CONTAINERS: Record<string, string> = {
  mov: "mp4",
  matroska: "mkv",
  avi: "avi",
  mpegts: "ts",
  flv: "flv",
  ogg: "ogg",
  mp3: "mp3",
  flac: "flac",
  wav: "wav",
  aac: "aac",
  asf: "asf",
  mpeg: "mpg",
};
const MAX_SIDE = 16384;

export const buildProbeArgs = (input: string) => [
  "-v",
  "error",
  ...INPUT_ARGS,
  "-print_format",
  "json",
  "-show_format",
  "-show_streams",
  input,
];

const rec = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
const num = (v: unknown) => (v === undefined || v === "" ? NaN : Number(v));

/** Leitet Art, Dauer und Maße aus ffprobe-JSON ab; alles Unbekannte wird abgelehnt. */
export function parseProbe(json: unknown): Probe {
  const root = rec(json);
  const format = rec(root.format);
  const container = String(format.format_name ?? "")
    .split(",")
    .find((t) => t in CONTAINERS);
  if (!container) throw new JobError("unsupported_format", true);

  const streams = Array.isArray(root.streams) ? root.streams.map(rec) : [];
  const picture = (s: Record<string, unknown>) => rec(s.disposition).attached_pic === 1;
  const video = streams.find((s) => s.codec_type === "video" && !picture(s));
  const audio = streams.find((s) => s.codec_type === "audio");
  const cover = streams.find((s) => s.codec_type === "video" && picture(s));
  const kind: ProbeKind | null = video ? "video" : audio ? "audio" : null;
  if (!kind) throw new JobError("unsupported_format", true);

  const durationMs = Math.round(num(format.duration) * 1000);
  if (!(durationMs > 0)) throw new JobError("corrupt", true);

  const dims = (s: Record<string, unknown> | undefined) => {
    let w = num(s?.width);
    let h = num(s?.height);
    const rotation = [
      ...(Array.isArray(s?.side_data_list) ? s.side_data_list.map(rec) : []),
      rec(s?.tags),
    ]
      .map((d) => num(d.rotation ?? d.rotate))
      .find(Number.isFinite);
    if (rotation !== undefined && Math.abs(rotation) % 180 === 90) [w, h] = [h, w];
    if (!(
      Number.isInteger(w) &&
      Number.isInteger(h) &&
      w > 0 &&
      h > 0 &&
      w <= MAX_SIDE &&
      h <= MAX_SIDE
    ))
      throw new JobError("corrupt", true);
    return { width: w, height: h };
  };
  // Ein unlesbares Cover macht die Folge nicht ungültig.
  const coverOf = (s: Record<string, unknown> | undefined) => {
    try {
      return s ? { index: Number(s.index), ...dims(s) } : null;
    } catch {
      return null;
    }
  };
  const index = (s: Record<string, unknown> | undefined) => (s ? Number(s.index) : null);

  const v = video ? dims(video) : { width: 0, height: 0 };
  const ext = kind === "audio" && container === "mov" ? "m4a" : CONTAINERS[container]!;
  return {
    kind,
    durationMs,
    ...v,
    video: index(video),
    audio: index(audio),
    cover: kind === "audio" ? coverOf(cover) : null,
    original: {
      ext,
      mime:
        container === "mov"
          ? kind === "video"
            ? "video/mp4"
            : "audio/mp4"
          : container === "mp3"
            ? "audio/mpeg"
            : "application/octet-stream",
    },
  };
}

export async function probeFile(input: string, signal?: AbortSignal): Promise<Probe> {
  const { stdout } = await run("ffprobe", buildProbeArgs(input), { timeoutMs: 30_000, signal });
  let json: unknown;
  try {
    json = JSON.parse(stdout);
  } catch {
    throw new JobError("corrupt", true);
  }
  return parseProbe(json);
}

/** Skaliert in die Box, nie hoch; gerade Maße, weil H.264 yuv420p sie verlangt. */
export function fit(w: number, h: number, boxW: number, boxH: number) {
  const f = Math.min(1, boxW / w, boxH / h);
  const even = (n: number) => Math.max(2, Math.floor((n * f) / 2) * 2);
  return { width: even(w), height: even(h) };
}
