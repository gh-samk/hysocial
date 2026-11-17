import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { owner, recoveryCode } from "@hysocial/db";

// Spion um die echte Funktion: gezählt wird, wie viele argon2-Vergleiche eine Anfrage auslöst.
vi.mock("./password.ts", async (orig) => {
  const real = await orig<typeof import("./password.ts")>();
  return {
    ...real,
    verifySecret: vi.fn(real.verifySecret),
  };
});
import { verifySecret } from "./password.ts";
import { CODE_COUNT, consumeRecoveryCode } from "./recovery-codes.ts";
import { createOwner, OWNER, setup } from "./test-helpers.ts";

beforeEach(() => {
  vi.mocked(verifySecret).mockClear();
});

describe("consumeRecoveryCode: Zeitverhalten", () => {
  it("unbekanntes Konto macht genauso viele Vergleiche wie ein Konto mit allen Codes", async () => {
    const t = setup();
    await createOwner(t);
    const known = t.db.select().from(owner).get()!.id;
    expect(await consumeRecoveryCode(t.db, known, "AAAA-AAAA-AAAA")).toBeNull();
    const knownCalls = vi.mocked(verifySecret).mock.calls.length;
    vi.mocked(verifySecret).mockClear();
    expect(await consumeRecoveryCode(t.db, undefined, "AAAA-AAAA-AAAA")).toBeNull();
    expect(vi.mocked(verifySecret).mock.calls).toHaveLength(CODE_COUNT);
    expect(knownCalls).toBe(CODE_COUNT);
  });
});

describe("consumeRecoveryCode: Dauer unabhängig vom Codestand", () => {
  it.each([10, 8, 0])("%i unverbrauchte Codes: immer CODE_COUNT Vergleiche", async (unused) => {
    const t = setup();
    await createOwner(t);
    const id = t.db.select().from(owner).get()!.id;
    const rows = t.db.select().from(recoveryCode).all();
    for (const row of rows.slice(0, CODE_COUNT - unused))
      t.db
        .update(recoveryCode)
        .set({ usedAt: new Date() })
        .where(eq(recoveryCode.id, row.id))
        .run();
    vi.mocked(verifySecret).mockClear();
    expect(await consumeRecoveryCode(t.db, id, "AAAA-AAAA-AAAA")).toBeNull();
    expect(vi.mocked(verifySecret).mock.calls).toHaveLength(CODE_COUNT);
  });

  it("per Endpunkt: bereits verbrauchter Code löst ebenfalls CODE_COUNT Vergleiche aus", async () => {
    const t = setup();
    const { recoveryCodes } = await createOwner(t);
    const recover = (code: string) =>
      t.call("POST", "/api/auth/recovery", { email: OWNER.email, code });
    expect((await recover(recoveryCodes[0]!)).status).toBe(200);
    vi.mocked(verifySecret).mockClear();
    expect((await recover(recoveryCodes[0]!)).status).toBe(401);
    expect(vi.mocked(verifySecret).mock.calls).toHaveLength(CODE_COUNT);
  });
});
