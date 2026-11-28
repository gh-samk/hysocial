import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import type { Env } from "@hysocial/config";
import { credential, owner, passwordReset, session, type Db } from "@hysocial/db";
import { clientIp } from "./client-ip.ts";
import {
  bad,
  challengeResponse,
  claim,
  displayName,
  email,
  guard,
  newPassword,
  parse,
} from "./http.ts";
import type { SendMail } from "./mail.ts";
import { hashSecret, verifySecret } from "./password.ts";
import { rpConfig, type ChallengeStore } from "./passkey.ts";
import { createAuthGate, createReauth, type AuthGate, type AuthVars } from "./reauth.ts";
import { recordFailure } from "./rate-limit.ts";
import { consumeRecoveryCode, regenerateCodes } from "./recovery-codes.ts";
import { csrfFor, csrfValid, currentSession, endSession, startSession } from "./session.ts";

export type AuthEnv = Pick<Env, "APP_URL" | "SESSION_SECRET" | "COOKIE_SECURE">;

const OPTIONS_MAX = 30;
const RESET_TTL_MS = 30 * 60_000;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64url");

export function authRoutes(
  env: AuthEnv,
  db: Db,
  challenges: ChallengeStore,
  sendMail?: SendMail,
  gate: AuthGate = createAuthGate(db),
) {
  const rp = rpConfig(env);
  const r = new Hono<AuthVars>();

  const authed = createMiddleware<AuthVars>(async (c, next) => {
    const s = currentSession(c, db, env);
    if (!s) return c.json({ error: "unauthorized" }, 401);
    if (c.req.method !== "GET" && !csrfValid(c, env, s.id)) return c.json({ error: "csrf" }, 403);
    c.set("ownerId", s.ownerId);
    c.set("sessionId", s.id);
    await next();
  });

  r.get("/config", (c) => c.json({ resetAvailable: Boolean(sendMail) }));

  r.get("/me", authed, (c) => {
    const o = db
      .select()
      .from(owner)
      .where(eq(owner.id, c.get("ownerId")))
      .get();
    if (!o) return c.json({ error: "unauthorized" }, 401);
    return c.json({ name: o.name, email: o.email, csrf: csrfFor(env, c.get("sessionId")) });
  });

  r.post("/logout", authed, (c) => {
    endSession(c, db, env);
    return c.body(null, 204);
  });

  const { keysFor, limitsFor, enter, succeed } = gate;
  const reauth = createReauth(db, gate);
  const credentialsError = (c: Parameters<typeof clientIp>[0]) =>
    c.json({ error: "credentials" }, 401);

  r.post("/login", async (c) => {
    const body = await parse(c, z.object({ email, password: z.string().max(256) }));
    if (!body) return bad(c);
    const keys = keysFor(c, body.email);
    const exit = enter(c, keys);
    if (typeof exit !== "function") return exit;
    try {
      const o = db.select().from(owner).where(eq(owner.email, body.email)).get();
      const cred =
        o &&
        db
          .select()
          .from(credential)
          .where(and(eq(credential.ownerId, o.id), eq(credential.type, "password")))
          .get();
      const ok = await verifySecret(cred?.secret, body.password);
      if (!o || !ok) {
        recordFailure(db, keys);
        return credentialsError(c);
      }
      succeed(keys);
      return c.json({ csrf: startSession(c, db, env, o.id) });
    } finally {
      exit();
    }
  });

  r.post("/recovery", async (c) => {
    const body = await parse(c, z.object({ email, code: z.string().max(64) }));
    if (!body) return bad(c);
    const keys = keysFor(c); // nur IP: 60 Bit Entropie, ein Konto-Zähler würde den Besitzer aussperren
    const exit = enter(c, keys);
    if (typeof exit !== "function") return exit;
    try {
      const o = db.select().from(owner).where(eq(owner.email, body.email)).get();
      const remaining = await consumeRecoveryCode(db, o?.id, body.code);
      if (!o || remaining === null) {
        recordFailure(db, keys);
        return c.json({ error: "recovery_invalid" }, 401);
      }
      succeed(keys);
      return c.json({ csrf: startSession(c, db, env, o.id, "recovery"), remaining });
    } finally {
      exit();
    }
  });

  r.post("/passkey/options", async (c) => {
    // Eigener Zähler: jede Anfrage legt eine Challenge im Speicher ab; ohne Grenze ließe sich die Map fluten.
    const blocked =
      guard(c, db, limitsFor(keysFor(c))) ??
      claim(c, db, [[`passkey-options:ip:${clientIp(c)}`, OPTIONS_MAX]]);
    if (blocked) return blocked;
    const options = await generateAuthenticationOptions({
      rpID: rp.rpID,
      userVerification: "required",
    });
    return c.json({
      options,
      challengeId: challenges.put({ kind: "login", challenge: options.challenge }),
    });
  });

  r.post("/passkey/login", async (c) => {
    const body = await parse(c, challengeResponse);
    if (!body) return bad(c);
    const keys = keysFor(c);
    const exit = enter(c, keys);
    if (typeof exit !== "function") return exit;
    try {
      const pending = challenges.take(body.challengeId, "login");
      const response = body.response as unknown as AuthenticationResponseJSON;
      const cred =
        pending &&
        typeof response.id === "string" &&
        db
          .select()
          .from(credential)
          .where(and(eq(credential.externalId, response.id), eq(credential.type, "passkey")))
          .get();
      let newCounter: number | undefined;
      if (pending && cred) {
        try {
          const v = await verifyAuthenticationResponse({
            response,
            expectedChallenge: pending.challenge,
            expectedOrigin: rp.origin,
            expectedRPID: rp.rpID,
            credential: {
              id: cred.externalId!,
              publicKey: Buffer.from(cred.secret, "base64url"),
              counter: cred.counter,
            },
          });
          if (v.verified) newCounter = v.authenticationInfo.newCounter;
        } catch {
          // ungültige Antwort zählt wie ein Fehlversuch
        }
      }
      if (!cred || newCounter === undefined) {
        recordFailure(db, keys);
        return credentialsError(c);
      }
      db.update(credential).set({ counter: newCounter }).where(eq(credential.id, cred.id)).run();
      return c.json({ csrf: startSession(c, db, env, cred.ownerId, "passkey") });
    } finally {
      exit();
    }
  });

  // Passkey zu einem bestehenden Konto hinzufügen (angemeldet + CSRF).
  // Die Re-Auth gilt hier; /register ist über die an den Besitzer gebundene Challenge (5 Minuten) abgedeckt.
  r.post("/passkey/register-options", authed, async (c) => {
    const given = await parse(c, z.object({ currentPassword: z.string().max(256).optional() }));
    const refused = await reauth(c, given?.currentPassword, { recovery: true });
    if (refused) return refused;
    const o = db
      .select()
      .from(owner)
      .where(eq(owner.id, c.get("ownerId")))
      .get()!;
    const existing = db
      .select()
      .from(credential)
      .where(and(eq(credential.ownerId, o.id), eq(credential.type, "passkey")))
      .all();
    const options = await generateRegistrationOptions({
      rpName: rp.rpName,
      rpID: rp.rpID,
      userName: o.email,
      userDisplayName: o.name,
      userID: new TextEncoder().encode(o.id),
      excludeCredentials: existing.map((e) => ({ id: e.externalId! })),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
    return c.json({
      options,
      challengeId: challenges.put({
        kind: "register",
        challenge: options.challenge,
        ownerId: o.id,
      }),
    });
  });

  r.post("/passkey/register", authed, async (c) => {
    const body = await parse(
      c,
      challengeResponse.extend({ label: z.string().trim().max(40).optional() }),
    );
    if (!body) return bad(c);
    const pending = challenges.take(body.challengeId, "register");
    if (!pending || pending.ownerId !== c.get("ownerId")) return bad(c);
    try {
      const v = await verifyRegistrationResponse({
        response: body.response as unknown as RegistrationResponseJSON,
        expectedChallenge: pending.challenge,
        expectedOrigin: rp.origin,
        expectedRPID: rp.rpID,
      });
      if (!v.verified) return bad(c);
      const { id, publicKey, counter } = v.registrationInfo.credential;
      db.insert(credential)
        .values({
          id: randomUUID(),
          ownerId: pending.ownerId!,
          type: "passkey",
          externalId: id,
          secret: b64(publicKey),
          counter,
          label: body.label || null,
          createdAt: new Date(),
        })
        .run();
    } catch {
      return bad(c);
    }
    return c.body(null, 204);
  });

  const reauthBody = z.object({ currentPassword: z.string().max(256).optional() });

  // Klartext-Codes gibt es nur in dieser Antwort; sie werden nie geloggt oder gespeichert (nur Hashes).
  r.post("/recovery-codes", authed, async (c) => {
    const given = await parse(c, reauthBody);
    const refused = await reauth(c, given?.currentPassword, { recovery: true });
    if (refused) return refused;
    const recoveryCodes = await regenerateCodes(db, c.get("ownerId"));
    return c.json({ recoveryCodes }, 200, { "Cache-Control": "no-store" });
  });

  // Nur Metadaten: nie secret oder externalId (Schlüsselmaterial).
  r.get("/credentials", authed, (c) =>
    c.json({
      items: db
        .select({
          id: credential.id,
          type: credential.type,
          label: credential.label,
          createdAt: credential.createdAt,
        })
        .from(credential)
        .where(eq(credential.ownerId, c.get("ownerId")))
        .orderBy(credential.createdAt)
        .all(),
    }),
  );

  // Entfernt einen eigenen Zugang (z. B. ein verlorenes Gerät), nie den letzten.
  r.delete("/credentials/:id", authed, async (c) => {
    const ownerId = c.get("ownerId");
    const id = c.req.param("id");
    const mine = and(eq(credential.id, id), eq(credential.ownerId, ownerId));
    const given = await parse(c, reauthBody);
    const refused = await reauth(c, given?.currentPassword);
    if (refused) return refused;
    if (!db.select({ id: credential.id }).from(credential).where(mine).get())
      return c.json({ error: "not_found" }, 404);
    const removed = db.transaction((tx) => {
      const n = tx
        .select({ id: credential.id })
        .from(credential)
        .where(eq(credential.ownerId, ownerId))
        .all().length;
      if (n < 2) return false;
      return tx.delete(credential).where(mine).run().changes === 1;
    });
    return removed ? c.body(null, 204) : c.json({ error: "last_credential" }, 409);
  });

  // Anzeigename ändern (angemeldet + CSRF, ohne Passwort).
  r.put("/profile/name", authed, async (c) => {
    const body = await parse(c, z.object({ name: displayName }));
    if (!body) return bad(c);
    db.update(owner)
      .set({ name: body.name })
      .where(eq(owner.id, c.get("ownerId")))
      .run();
    return c.json({ name: body.name });
  });

  // E-Mail-Adresse ändern (angemeldet + CSRF + Re-Auth); ohne SMTP gilt sie sofort, es gibt keine Bestätigungsmail.
  r.put("/profile/email", authed, async (c) => {
    const body = await parse(
      c,
      z.object({ email, currentPassword: z.string().max(256).optional() }),
    );
    if (!body) return bad(c);
    const refused = await reauth(c, body.currentPassword);
    if (refused) return refused;
    const ownerId = c.get("ownerId");
    const taken = db.select({ id: owner.id }).from(owner).where(eq(owner.email, body.email)).get();
    if (taken && taken.id !== ownerId) return c.json({ error: "email_taken" }, 409);
    try {
      db.update(owner).set({ email: body.email }).where(eq(owner.id, ownerId)).run();
    } catch (e) {
      // Wettlauf zwischen Prüfung und Update: UNIQUE greift trotzdem
      if (String((e as { code?: unknown }).code).startsWith("SQLITE_CONSTRAINT"))
        return c.json({ error: "email_taken" }, 409);
      throw e;
    }
    dropOpenResets(db, ownerId); // ein Reset-Link gilt nur für die Adresse, an die er ging
    return c.json({ email: body.email });
  });

  // Passwort ersetzen (angemeldet + CSRF + Re-Auth); beendet alle Sitzungen und startet eine neue.
  r.put("/password", authed, async (c) => {
    const body = await parse(
      c,
      z.object({ password: newPassword, currentPassword: z.string().max(256).optional() }),
    );
    if (!body) return bad(c);
    const refused = await reauth(c, body.currentPassword, { recovery: true });
    if (refused) return refused;
    const ownerId = c.get("ownerId");
    const hash = await hashSecret(body.password);
    db.transaction((tx) => {
      setPassword(tx, ownerId, hash);
      tx.delete(session).where(eq(session.ownerId, ownerId)).run();
    });
    return c.json({ csrf: startSession(c, db, env, ownerId) });
  });

  if (sendMail) {
    r.post("/reset-request", async (c) => {
      const body = await parse(c, z.object({ email }));
      if (!body) return bad(c);
      // Jede Anfrage zählt (Mail-Flut), auch für unbekannte Adressen; Antwort bleibt neutral.
      const keys = [`reset:ip:${clientIp(c)}`, `reset:acct:${body.email}`];
      const blocked = guard(c, db, [
        [keys[0]!, 5],
        [keys[1]!, 3],
      ]);
      if (blocked) return blocked;
      recordFailure(db, keys);
      const o = db.select().from(owner).where(eq(owner.email, body.email)).get();
      if (o) {
        const token = randomBytes(32).toString("base64url");
        const now = Date.now();
        db.transaction((tx) => {
          dropOpenResets(tx, o.id); // ein neuer Reset macht ältere offene Links ungültig
          tx.insert(passwordReset)
            .values({
              id: sha256(token),
              ownerId: o.id,
              expiresAt: new Date(now + RESET_TTL_MS),
              createdAt: new Date(now),
            })
            .run();
        });
        const link = new URL("/reset", env.APP_URL); // Host nie aus dem Request
        link.searchParams.set("token", token);
        // Nicht abwarten: die Antwortzeit verrät sonst, ob das Konto existiert. Fehler ohne Token/Adresse loggen.
        sendMail(
          o.email,
          "HySocial: Passwort zurücksetzen / Reset your password",
          `${link.href}\n\nGültig 30 Minuten / valid for 30 minutes.`,
        ).catch((err: unknown) =>
          console.error(
            "Reset-Mail fehlgeschlagen:",
            err instanceof Error ? err.name : "unbekannt",
          ),
        );
      }
      return c.json({ ok: true });
    });

    r.post("/reset", async (c) => {
      const body = await parse(c, z.object({ token: z.string().max(100), password: newPassword }));
      if (!body) return bad(c);
      const keys = [`auth:ip:${clientIp(c)}`];
      const exit = enter(c, keys);
      if (typeof exit !== "function") return exit;
      try {
        const passwordHash = await hashSecret(body.password);
        const ownerId = db.transaction((tx) => {
          const used = tx
            .update(passwordReset)
            .set({ usedAt: new Date() })
            .where(
              and(
                eq(passwordReset.id, sha256(body.token)),
                isNull(passwordReset.usedAt),
                gt(passwordReset.expiresAt, new Date()),
              ),
            )
            .returning({ ownerId: passwordReset.ownerId })
            .get();
          if (!used) return null;
          setPassword(tx, used.ownerId, passwordHash);
          tx.delete(session).where(eq(session.ownerId, used.ownerId)).run();
          return used.ownerId;
        });
        if (!ownerId) {
          recordFailure(db, keys);
          return c.json({ error: "link_invalid" }, 400);
        }
        return c.body(null, 204);
      } finally {
        exit();
      }
    });
  }

  return r;
}

const dropOpenResets = (db: Pick<Db, "delete">, ownerId: string) =>
  db
    .delete(passwordReset)
    .where(and(eq(passwordReset.ownerId, ownerId), isNull(passwordReset.usedAt)))
    .run();

/** Ersetzt (oder legt an) das Passwort-Credential und macht offene Reset-Links ungültig; alte Sitzungen räumt der Aufrufer ab. */
function setPassword(db: Pick<Db, "delete" | "insert">, ownerId: string, hash: string) {
  dropOpenResets(db, ownerId);
  db.delete(credential)
    .where(and(eq(credential.ownerId, ownerId), eq(credential.type, "password")))
    .run();
  db.insert(credential)
    .values({ id: randomUUID(), ownerId, type: "password", secret: hash, createdAt: new Date() })
    .run();
}
