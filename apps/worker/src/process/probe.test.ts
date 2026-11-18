import { describe, expect, it } from "vitest";
import { JobError } from "../errors.ts";
import { buildProbeArgs, fit, parseProbe } from "./probe.ts";

const vstream = (o: object = {}) => ({
  index: 0,
  codec_type: "video",
  width: 1920,
  height: 1080,
  ...o,
});
const astream = (o: object = {}) => ({ index: 1, codec_type: "audio", ...o });
const mp4 = { format_name: "mov,mp4,m4a,3gp,3g2,mj2", duration: "5.040000" };

const code = (json: unknown) => {
  try {
    parseProbe(json);
  } catch (e) {
    return (e as JobError).code;
  }
};

describe("parseProbe", () => {
  it("MP4 mit Video und Audio", () => {
    expect(parseProbe({ format: mp4, streams: [vstream(), astream()] })).toEqual({
      kind: "video",
      durationMs: 5040,
      width: 1920,
      height: 1080,
      video: 0,
      audio: 1,
      cover: null,
      original: { ext: "mp4", mime: "video/mp4" },
    });
  });
  it("Handyvideo mit Drehung: Anzeigemaße vertauscht (side_data und tags)", () => {
    const a = parseProbe({
      format: mp4,
      streams: [vstream({ side_data_list: [{ rotation: -90 }] })],
    });
    const b = parseProbe({ format: mp4, streams: [vstream({ tags: { rotate: "90" } })] });
    expect([a.width, a.height, a.audio]).toEqual([1080, 1920, null]);
    expect([b.width, b.height]).toEqual([1080, 1920]);
  });
  it("Podcast: m4a, mp3 mit Cover (attached_pic ist kein Video)", () => {
    expect(parseProbe({ format: mp4, streams: [astream({ index: 0 })] })).toMatchObject({
      kind: "audio",
      audio: 0,
      video: null,
      cover: null,
      original: { ext: "m4a", mime: "audio/mp4" },
    });
    const mp3 = parseProbe({
      format: { format_name: "mp3", duration: "61.5" },
      streams: [
        astream({ index: 0 }),
        vstream({ index: 1, width: 600, height: 600, disposition: { attached_pic: 1 } }),
      ],
    });
    expect(mp3).toMatchObject({
      kind: "audio",
      durationMs: 61500,
      cover: { index: 1, width: 600, height: 600 },
      original: { ext: "mp3", mime: "audio/mpeg" },
    });
  });
  it("Cover ohne Maße macht die Folge nicht ungültig", () => {
    const p = parseProbe({
      format: { format_name: "mp3", duration: "10" },
      streams: [astream(), { index: 1, codec_type: "video", disposition: { attached_pic: 1 } }],
    });
    expect(p.cover).toBeNull();
  });
  it("lehnt Fremdformate ab: Bild, HLS, concat, leer", () => {
    expect(
      code({
        format: { format_name: "image2", duration: "0.04" },
        streams: [vstream({ codec_name: "mjpeg" })],
      }),
    ).toBe("unsupported_format");
    expect(code({ format: { format_name: "png_pipe" }, streams: [vstream()] })).toBe(
      "unsupported_format",
    );
    expect(code({ format: { format_name: "hls", duration: "10" }, streams: [vstream()] })).toBe(
      "unsupported_format",
    );
    expect(code({ format: { format_name: "concat", duration: "10" }, streams: [vstream()] })).toBe(
      "unsupported_format",
    );
    expect(code({})).toBe("unsupported_format");
    expect(code(null)).toBe("unsupported_format");
    expect(code({ format: mp4, streams: [{ index: 0, codec_type: "data" }] })).toBe(
      "unsupported_format",
    );
  });
  it("lehnt unplausible Dauer und Maße ab", () => {
    expect(code({ format: { ...mp4, duration: "N/A" }, streams: [vstream()] })).toBe("corrupt");
    expect(code({ format: { ...mp4, duration: "0" }, streams: [vstream()] })).toBe("corrupt");
    expect(code({ format: mp4, streams: [vstream({ width: 0 })] })).toBe("corrupt");
    expect(code({ format: mp4, streams: [vstream({ width: 99999 })] })).toBe("corrupt");
    expect(code({ format: mp4, streams: [vstream({ width: "1920; rm" })] })).toBe("corrupt");
  });
  it("alle Ablehnungen sind permanent", () => {
    expect(() => parseProbe({})).toThrowError(expect.objectContaining({ permanent: true }));
  });
});

describe("Argument-Builder und fit", () => {
  it("ffprobe: nur Datei-Protokoll, Eingabe zuletzt", () => {
    expect(buildProbeArgs("/data/tmp/uploads/x")).toMatchInlineSnapshot(`
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        "/data/tmp/uploads/x",
      ]
    `);
  });
  it("fit skaliert nie hoch und liefert gerade Maße", () => {
    expect(fit(3840, 2160, 1920, 1080)).toEqual({ width: 1920, height: 1080 });
    expect(fit(640, 360, 1920, 1080)).toEqual({ width: 640, height: 360 });
    expect(fit(1001, 777, 1920, 1080)).toEqual({ width: 1000, height: 776 });
    expect(fit(1080, 2400, 1080, 1920)).toEqual({ width: 864, height: 1920 });
  });
});
