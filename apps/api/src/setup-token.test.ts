import { describe, expect, it } from "vitest";
import { openDb } from "@hysocial/db";
import { consumeSetupToken, needsSetup } from "./setup-token.ts";

const TOKEN = "setup-token-1234567";

describe("consumeSetupToken", () => {
  it("falsches Token: invalid, Setup bleibt offen", () => {
    const db = openDb(":memory:");
    expect(consumeSetupToken(db, TOKEN, "falsch")).toBe("invalid");
    expect(consumeSetupToken(db, TOKEN, "")).toBe("invalid");
    expect(needsSetup(db)).toBe(true);
  });

  it("richtiges Token gilt genau einmal, danach gone (410)", () => {
    const db = openDb(":memory:");
    expect(consumeSetupToken(db, TOKEN, TOKEN)).toBe("ok");
    expect(needsSetup(db)).toBe(false);
    expect(consumeSetupToken(db, TOKEN, TOKEN)).toBe("gone");
    expect(consumeSetupToken(db, TOKEN, "falsch")).toBe("gone");
  });
});
