import { describe, expect, it } from "vitest";
import { TIP_DELAY_MS, tipAllowed, tipDelay, tipLeft } from "./chips.ts";

describe("Chip-Tooltip", () => {
  it("350 ms Verzögerung, direkt nach einem anderen Tooltip keine", () => {
    expect(tipDelay(false)).toBe(TIP_DELAY_MS);
    expect(tipDelay(true)).toBe(0);
  });

  it("nie auf dem aktiven Chip und nicht nach Escape", () => {
    expect(tipAllowed({ pressed: false, dismissed: false })).toBe(true);
    expect(tipAllowed({ pressed: true, dismissed: false })).toBe(false);
    expect(tipAllowed({ pressed: false, dismissed: true })).toBe(false);
  });

  it("mittig unter dem Chip, am Rand im Fenster gehalten", () => {
    expect(tipLeft(100, 44, 60, 390)).toBe(92);
    expect(tipLeft(0, 44, 100, 390)).toBe(8);
    expect(tipLeft(380, 44, 100, 390)).toBe(282);
  });
});
