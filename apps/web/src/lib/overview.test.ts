import { describe, expect, it } from "vitest";
import { storageShares } from "./overview.ts";

describe("storageShares", () => {
  it("teilt den belegten Speicher in Anteile, die zusammen 1 ergeben", () => {
    const s = storageShares({ videos: 600, images: 300, audio: 100 });
    expect(s).toEqual({ videos: 0.6, images: 0.3, audio: 0.1 });
  });
  it("ohne Belegung keine Anteile statt Division durch null", () => {
    expect(storageShares({ videos: 0, images: 0, audio: 0 })).toEqual({
      videos: 0,
      images: 0,
      audio: 0,
    });
  });
});
