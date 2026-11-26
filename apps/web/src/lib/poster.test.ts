import { describe, expect, it } from "vitest";
import {
  checkPosterFile,
  clock,
  hasPoster,
  posterErrorKey,
  posterSpec,
  ratioLabel,
} from "./poster.ts";

describe("Titelbild", () => {
  it("nur Video und Reel haben eines, Format und Mindestbreite je Typ", () => {
    expect(hasPoster("video")).toBe(true);
    expect(hasPoster("reel")).toBe(true);
    expect(hasPoster("image")).toBe(false);
    expect(hasPoster("podcast")).toBe(false);
    expect(posterSpec("video")).toMatchObject({ ratio: "16:9", min: 640, max: 5 });
    expect(posterSpec("reel")).toMatchObject({ ratio: "9:16", min: 360, max: 5 });
  });

  it("ordnet Fehler der API und Statuscodes den Meldungen zu", () => {
    expect(posterErrorKey("too_small")).toBe("poster.errSmall");
    expect(posterErrorKey("too_large")).toBe("poster.errBig");
    expect(posterErrorKey(undefined, 413)).toBe("poster.errBig");
    expect(posterErrorKey("bad_format", 400)).toBe("poster.errFormat");
    expect(posterErrorKey(undefined, 500)).toBe("media.saveError");
  });

  it("prüft Typ und Größe vor dem Upload", () => {
    expect(checkPosterFile({ type: "image/png", size: 1000 })).toBeNull();
    expect(checkPosterFile({ type: "image/gif", size: 1000 })).toBe("poster.errFormat");
    expect(checkPosterFile({ type: "image/webp", size: 5 * 1024 * 1024 + 1 })).toBe(
      "poster.errBig",
    );
    expect(checkPosterFile({ type: "image/webp", size: 5 * 1024 * 1024 })).toBeNull();
  });

  it("benennt Seitenverhältnisse und formatiert die Zeit", () => {
    expect(ratioLabel(1200, 800)).toBe("3:2");
    expect(ratioLabel(1080, 1920)).toBe("9:16");
    expect(ratioLabel(100, 30)).toBe("3.33:1");
    expect(clock(0)).toBe("0:00");
    expect(clock(125.9)).toBe("2:05");
  });
});
