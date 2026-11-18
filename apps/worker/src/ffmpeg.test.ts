import { describe, expect, it } from "vitest";
import { FfmpegError, run } from "./ffmpeg.ts";

const node = (code: string, o: { timeoutMs?: number; signal?: AbortSignal } = {}) =>
  run(process.execPath, ["-e", code], { timeoutMs: o.timeoutMs ?? 5000, signal: o.signal });
const kind = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e) => (e as FfmpegError).kind,
  );

describe("run (spawn-Hülle)", () => {
  it("liefert stdout; Argumente gehen ohne Shell durch", async () => {
    const r = await run(process.execPath, ["-p", "process.argv[1]", "$(echo pwned); `x`"], {
      timeoutMs: 5000,
    });
    expect(r.stdout.trim()).toBe("$(echo pwned); `x`");
  });
  it("Timeout beendet den Prozess", async () => {
    expect(await kind(node("setTimeout(()=>{},60000)", { timeoutMs: 100 }))).toBe("timeout");
  });
  it("Abbruch per Signal", async () => {
    const ac = new AbortController();
    const p = kind(node("setTimeout(()=>{},60000)", { signal: ac.signal }));
    setTimeout(() => ac.abort(), 50);
    expect(await p).toBe("aborted");
    expect(await kind(node("1", { signal: ac.signal }))).toBe("aborted");
  });
  it("Exit-Code ungleich 0 und begrenzte stderr", async () => {
    const e = (await node("process.stderr.write('x'.repeat(100000)); process.exit(3)").catch(
      (x) => x,
    )) as FfmpegError;
    expect(e.kind).toBe("exit");
    expect(e.stderr.length).toBeLessThanOrEqual(8 * 1024);
  });
  it("begrenzte stdout", async () => {
    expect(
      await kind(node("process.stdout.write('x'.repeat(3e6)); setTimeout(()=>{},60000)")),
    ).toBe("output_limit");
  });
  it("unbekanntes Programm", async () => {
    expect(await kind(run("/nonexistent/bin", [], { timeoutMs: 1000 }))).toBe("spawn");
  });
});
