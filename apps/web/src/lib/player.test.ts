import { describe, expect, it } from "vitest";
import {
  autoplayAllowed,
  formatClock,
  formatRate,
  isNear,
  pickActive,
  RATES,
  seekKey,
  skipTo,
  stepIndex,
  stepRate,
} from "./player.ts";

describe("stepRate", () => {
  it("geht eine Stufe weiter und bleibt an den Enden", () => {
    expect(stepRate(1, 1)).toBe(1.25);
    expect(stepRate(1, -1)).toBe(0.75);
    expect(stepRate(2, 1)).toBe(2);
    expect(stepRate(0.5, -1)).toBe(0.5);
    expect(RATES).toHaveLength(7);
  });
  it("unbekannter Wert zählt als Normaltempo", () => {
    expect(stepRate(1.1, 1)).toBe(1.25);
  });
  it("Zahl in der Schreibweise der Sprache", () => {
    expect(formatRate(1.25, "de")).toBe("1,25");
    expect(formatRate(1.25, "en")).toBe("1.25");
    expect(formatRate(2, "de")).toBe("2");
  });
});

describe("skipTo", () => {
  it("klemmt auf 0 und auf die Dauer", () => {
    expect(skipTo(100, -15, 200)).toBe(85);
    expect(skipTo(10, -15, 200)).toBe(0);
    expect(skipTo(190, 30, 200)).toBe(200);
  });
  it("ohne bekannte Dauer nur nach unten geklemmt", () => {
    expect(skipTo(5, 30, Number.NaN)).toBe(35);
    expect(skipTo(5, -30, Number.NaN)).toBe(0);
  });
});

describe("formatClock", () => {
  it("m:ss, h:mm:ss und Platzhalter", () => {
    expect(formatClock(12)).toBe("0:12");
    expect(formatClock(220.4)).toBe("3:40");
    expect(formatClock(3725)).toBe("1:02:05");
    expect(formatClock(Number.NaN)).toBe("–:––");
    expect(formatClock(Number.POSITIVE_INFINITY)).toBe("–:––");
  });
});

describe("pickActive", () => {
  const order = ["a", "b", "c"];
  it("größter Sichtanteil ab 50 %", () => {
    expect(
      pickActive(
        new Map([
          ["a", 0.3],
          ["b", 0.7],
          ["c", 0.3],
        ]),
        order,
      ),
    ).toBe("b");
    expect(
      pickActive(
        new Map([
          ["a", 0.4],
          ["b", 0.49],
        ]),
        order,
      ),
    ).toBeNull();
    expect(pickActive(new Map([["a", 0.5]]), order)).toBe("a");
  });
  it("bei Gleichstand das erste im Dokument", () => {
    expect(
      pickActive(
        new Map([
          ["c", 0.8],
          ["b", 0.8],
        ]),
        order,
      ),
    ).toBe("b");
  });
  it("ignoriert Einträge, die nicht mehr im Dokument stehen", () => {
    expect(pickActive(new Map([["weg", 1]]), order)).toBeNull();
  });
});

describe("autoplayAllowed und isNear", () => {
  it("jede Sperre schaltet Autoplay aus", () => {
    const ok = { instance: true, reducedMotion: false, saveData: false };
    expect(autoplayAllowed(ok)).toBe(true);
    expect(autoplayAllowed({ ...ok, instance: false })).toBe(false);
    expect(autoplayAllowed({ ...ok, reducedMotion: true })).toBe(false);
    expect(autoplayAllowed({ ...ok, saveData: true })).toBe(false);
  });
  it("Nachbarn laden vor, im Datensparmodus nur das aktive", () => {
    expect(isNear(3, 2, false)).toBe(true);
    expect(isNear(4, 2, false)).toBe(false);
    expect(isNear(3, 2, true)).toBe(false);
    expect(isNear(2, 2, true)).toBe(true);
    expect(isNear(0, -1, false)).toBe(false);
  });
});

describe("seekKey und stepIndex", () => {
  it("Pfeile 5 %, Home und Ende, geklemmt, sonst nichts", () => {
    expect(seekKey("ArrowRight", 0.5)).toBe(0.55);
    expect(seekKey("ArrowLeft", 0.02)).toBe(0);
    expect(seekKey("End", 0.2)).toBe(1);
    expect(seekKey("Home", 0.2)).toBe(0);
    expect(seekKey("a", 0.2)).toBeNull();
  });
  it("Schritt = letzte Oberkante bei oder über dem Container", () => {
    expect(stepIndex([0, 800, 1600], 0)).toBe(0);
    expect(stepIndex([0, 800, 1600], 795)).toBe(1);
    expect(stepIndex([0, 800, 1600], 5000)).toBe(2);
    expect(stepIndex([], 10)).toBe(0);
  });
});
