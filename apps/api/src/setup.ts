import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import type { Env } from "@hysocial/config";
import { credential, owner, recoveryCode, setupState, type Db } from "@hysocial/db";
import { clientIp } from "./client-ip.ts";
import { bad, challengeResponse, displayName, email, guard, newPassword, parse } from "./http.ts";
import { loadOrganisation } from "./organisation.ts";
import { hashSecret } from "./password.ts";
import { rpConfig, type ChallengeStore } from "./passkey.ts";
import { recordFailure } from "./rate-limit.ts";
import { generateCodes } from "./recovery-codes.ts";
import { safeEqual } from "./safe-equal.ts";
import { type SessionEnv, startSession } from "./session.ts";
import { consumeSetupToken, needsSetup } from "./setup-token.ts";

export type SetupEnv = Pick<Env, "APP_URL" | "SETUP_TOKEN"> & SessionEnv;

const IP_MAX = 10;
const token = z.string().max(200);
const account = { token, name: displayName, email };
const body = z.discriminatedUnion("method", [
  z.object({ ...account, method: z.literal("password"), password: newPassword }),
  z.object({ ...account, method: z.literal("passkey") }).extend(challengeResponse.shape),
]);

export function setupRoutes(env: SetupEnv, db: Db, challenges: ChallengeStore) {
  const rp = rpConfig(env);
  const r = new Hono();

  /** Prüft das Token, ohne es zu verbrauchen: 410 wenn fertig, 403 bei falschem Token, sonst undefined. */
  const precheck = (c: Parameters<typeof clientIp>[0], given: string) => {
    const keys = [`setup:ip:${clientIp(c)}`];
    const blocked = guard(c, db, [[keys[0]!, IP_MAX]]);
    if (blocked) return blocked;
    if (!needsSetup(db)) return c.json({ error: "gone" }, 410);
    if (!safeEqual(env.SETUP_TOKEN, given)) {
      recordFailure(db, keys);
      return c.json({ error: "token_invalid" }, 403);
    }
    return undefined;
  };

  r.post("/check", async (c) => {
    const b = await parse(c, z.object({ token }));
    if (!b) return bad(c);
    const refused = precheck(c, b.token);
    if (refused) return refused;
    // Erst mit gültigem Code: was saas-instant schon über die Organisation weiß (die Einrichtung fragt es dann nicht noch einmal)
    const o = loadOrganisation(db);
    return o.contactEmail
      ? c.json({
          organisation: { name: o.name, email: o.contactEmail, contactName: o.contactName },
        })
      : c.body(null, 204);
  });

  r.post("/passkey-options", async (c) => {
    const b = await parse(c, z.object(account));
    if (!b) return bad(c);
    const refused = precheck(c, b.token);
    if (refused) return refused;
    const ownerId = randomUUID();
    const options = await generateRegistrationOptions({
      rpName: rp.rpName,
      rpID: rp.rpID,
      userName: b.email,
      userDisplayName: b.name,
      userID: new TextEncoder().encode(ownerId),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    return c.json({
      options,
      challengeId: challenges.put({
        kind: "register",
        challenge: options.challenge,
        ownerId,
        name: b.name,
        email: b.email,
      }),
    });
  });

  r.post("/", async (c) => {
    const b = await parse(c, body);
    if (!b) return bad(c);
    const refused = precheck(c, b.token);
    if (refused) return refused;

    // Alles Asynchrone vor der Transaktion, damit sie kurz und synchron bleibt.
    let ownerId: string = randomUUID();
    let name = b.name;
    let mail = b.email;
    let cred: {
      type: "password" | "passkey";
      externalId?: string;
      secret: string;
      counter?: number;
    };
    if (b.method === "password") {
      cred = { type: "password", secret: await hashSecret(b.password) };
    } else {
      const pending = challenges.take(b.challengeId, "register");
      if (!pending?.ownerId || pending.name !== b.name || pending.email !== b.email) return bad(c);
      ownerId = pending.ownerId;
      name = pending.name;
      mail = pending.email;
      try {
        const v = await verifyRegistrationResponse({
          response: b.response as unknown as RegistrationResponseJSON,
          expectedChallenge: pending.challenge,
          expectedOrigin: rp.origin,
          expectedRPID: rp.rpID,
        });
        if (!v.verified) return bad(c);
        const k = v.registrationInfo.credential;
        cred = {
          type: "passkey",
          externalId: k.id,
          secret: Buffer.from(k.publicKey).toString("base64url"),
          counter: k.counter,
        };
      } catch {
        return bad(c);
      }
    }
    const codes = await generateCodes();

    // Token-Verbrauch und Besitzer-Anlage in EINER Transaktion: bei Fehlschlag bleibt das Token gültig.
    const outcome = db.transaction((tx) => {
      const used = consumeSetupToken(tx, env.SETUP_TOKEN, b.token);
      if (used !== "ok") return used;
      const now = new Date();
      tx.insert(owner).values({ id: ownerId, name, email: mail, createdAt: now }).run();
      tx.insert(credential)
        .values({ id: randomUUID(), ownerId, createdAt: now, ...cred })
        .run();
      tx.insert(recoveryCode)
        .values(
          codes.hashes.map((codeHash) => ({ id: randomUUID(), ownerId, codeHash, createdAt: now })),
        )
        .run();
      tx.update(setupState).set({ ownerId }).where(eq(setupState.id, 1)).run();
      return "ok" as const;
    });
    if (outcome === "gone") return c.json({ error: "gone" }, 410);
    if (outcome === "invalid") return c.json({ error: "token_invalid" }, 403);
    return c.json(
      { recoveryCodes: codes.plain, csrf: startSession(c, db, env, ownerId, b.method) },
      201,
    );
  });

  return r;
}
