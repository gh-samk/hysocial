import { spawn } from "node:child_process";

export type FfmpegFailure = "timeout" | "aborted" | "output_limit" | "exit" | "spawn";

export class FfmpegError extends Error {
  constructor(
    readonly kind: FfmpegFailure,
    readonly stderr = "",
  ) {
    super(`ffmpeg_${kind}`);
  }
}

/** Nur Dateien: kein http/tcp/concat-Nachladen aus präparierten Containern (SSRF/LFI). */
export const INPUT_ARGS = ["-protocol_whitelist", "file"] as const;
export const FFMPEG_BASE = [
  "-nostdin",
  "-hide_banner",
  "-loglevel",
  "error",
  ...INPUT_ARGS,
] as const;

const MAX_STDOUT = 1024 * 1024;
const MAX_STDERR = 8 * 1024;

/** Startet ein Programm ohne Shell; Argumente nur als Array. stderr behält nur das Ende. */
export function run(
  bin: string,
  args: readonly string[],
  o: { timeoutMs: number; signal?: AbortSignal },
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (o.signal?.aborted) return reject(new FfmpegError("aborted"));
    const p = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"], shell: false });
    let stdout = "";
    let stderr = "";
    let reason: FfmpegFailure | null = null;
    const stop = (r: FfmpegFailure) => {
      reason ??= r;
      p.kill("SIGKILL");
    };
    const timer = setTimeout(() => stop("timeout"), o.timeoutMs);
    const onAbort = () => stop("aborted");
    o.signal?.addEventListener("abort", onAbort, { once: true });
    const done = () => {
      clearTimeout(timer);
      o.signal?.removeEventListener("abort", onAbort);
    };
    p.stdout.setEncoding("utf8").on("data", (d: string) => {
      stdout += d;
      if (stdout.length > MAX_STDOUT) stop("output_limit");
    });
    p.stderr.setEncoding("utf8").on("data", (d: string) => {
      stderr = (stderr + d).slice(-MAX_STDERR);
    });
    p.on("error", () => {
      done();
      reject(new FfmpegError("spawn"));
    });
    p.on("close", (code) => {
      done();
      if (reason) reject(new FfmpegError(reason, stderr));
      else if (code !== 0) reject(new FfmpegError("exit", stderr));
      else resolve({ stdout, stderr });
    });
  });
}
