import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { Hono, type Context } from "hono";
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
import { bad, challengeResponse, busy, claim, email, guard, newPassword, parse } from "./http.ts";
import type { SendMail } from "./mail.ts";
import { hashSecret, verifySecret } from "./password.ts";
import { rpConfig, type ChallengeStore } from "./passkey.ts";
import { clearFailures, recordFailure } from "./rate-limit.ts";
import { consumeRecoveryCode } from "./recovery-codes.ts";
import { csrfFor, csrfValid, currentSession, endSession, startSession } from "./session.ts";

export type AuthEnv = Pick<Env, "APP_URL" | "SESSION_SECRET" | "COOKIE_SECURE">;

const IP_MAX = 20;
const ACCOUNT_MAX = 10;
const OPTIONS_MAX = 30;
const INFLIGHT_MAX = 5;
const REAUTH_MS = 10 * 60_000;
const RESET_TTL_MS = 30 * 60_000;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64url");

type AuthVars = { Variables: { ownerId: string; sessionId: string } };
type AuthCtx = Context<AuthVars>;

export function authRoutes(env: AuthEnv, db: Db, challenges: ChallengeStore, sendMail?: SendMail) {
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

  // Semantik: Nur Fehlversuche zählen, und zwar synchron NACH der Prüfung (kein await zwischen Zählen und Ergebnis),
  // damit parallele korrekte Anmeldungen das Limit nicht verbrauchen. Gegen Floods mit argon2-Last begrenzt ein
  // Deckel die gleichzeitig laufenden Prüfungen je Schlüssel (IP, Konto); darüber gibt es 429, auch für korrekte
  // Anmeldungen. Folge: Ein Zähler kann bis ACCOUNT_MAX - 1 + INFLIGHT_MAX (14 statt 10) steigen,
  // das Limit also um höchstens INFLIGHT_MAX - 1 Versuche überschritten werden.
  // Erfolg setzt den Konto-Zähler zurück. shortcut: Deckel nur im Prozessspeicher, bei mehreren API-Instanzen
  // je Instanz.
  const inflight = new Map<string, number>();
  const keysFor = (c: Parameters<typeof clientIp>[0], mail?: string) => {
    const ip = `auth:ip:${clientIp(c)}`;
    return mail ? [ip, `auth:acct:${mail}`] : [ip];
  };
  const limitsFor = (keys: string[]): [string, number][] =>
    keys.map((k) => [k, k.startsWith("auth:ip:") ? IP_MAX : ACCOUNT_MAX]);
  /** 429-Antwort bei erreichtem Limit oder Deckel, sonst eine Freigabefunktion (im finally aufrufen). */
  const enter = (c: Parameters<typeof clientIp>[0], keys: string[]) => {
    const blocked = guard(c, db, limitsFor(keys));
    if (blocked) return blocked;
    if (keys.some((k) => (inflight.get(k) ?? 0) >= INFLIGHT_MAX)) return busy(c);
    for (const k of keys) inflight.set(k, (inflight.get(k) ?? 0) + 1);
    return () => {
      for (const k of keys) {
        const n = inflight.get(k)! - 1;
        if (n) inflight.set(k, n);
        else inflight.delete(k);
      }
    };
  };
  const succeed = ([, acct]: string[]) => {
    if (acct) clearFailures(db, acct);
  };
  const credentialsError = (c: Parameters<typeof clientIp>[0]) =>
    c.json({ error: "credentials" }, 401);

  /**
   * Re-Auth für sensible Aktionen (Passwort ändern, Passkey hinzufügen), damit eine gestohlene Session allein nicht
   * reicht: Wer ein Passwort hat, muss es erneut angeben (gleiche Zähler wie beim Login). Wer keins hat (nur
   * Passkey/Wiederherstellungscode), braucht eine Session, die höchstens 10 Minuten alt ist, also frisch angemeldet.
   * Liefert eine Fehlerantwort oder undefined.
   */
  const reauth = async (c: AuthCtx, currentPassword: string | undefined) => {
    const o = db
      .select()
      .from(owner)
      .where(eq(owner.id, c.get("ownerId")))
      .get()!;
    const cred = db
      .select()
      .from(credential)
      .where(and(eq(credential.ownerId, o.id), eq(credential.type, "password")))
      .get();
    if (!cred) {
      const s = db
        .select()
        .from(session)
        .where(eq(session.id, c.get("sessionId")))
        .get();
      return s && Date.now() - s.createdAt.getTime() <= REAUTH_MS
        ? undefined
        : c.json({ error: "reauth" }, 403);
    }
    if (!currentPassword) return c.json({ error: "reauth" }, 403);
    const keys = keysFor(c, o.email);
    const exit = enter(c, keys);
    if (typeof exit !== "function") return exit;
    try {
      if (!(await verifySecret(cred.secret, currentPassword))) {
        recordFailure(db, keys);
        return c.json({ error: "reauth" }, 403);
      }
      succeed(keys);
      return undefined;
    } finally {
      exit();
    }
  };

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
    const keys = keysFor(c, body.email);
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
      return c.json({ csrf: startSession(c, db, env, o.id), remaining });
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
      userVerification: "preferred",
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
      return c.json({ csrf: startSession(c, db, env, cred.ownerId) });
    } finally {
      exit();
    }
  });

  // Passkey zu einem bestehenden Konto hinzufügen (angemeldet + CSRF).
  // Die Re-Auth gilt hier; /register ist über die an den Besitzer gebundene Challenge (5 Minuten) abgedeckt.
  r.post("/passkey/register-options", authed, async (c) => {
    const given = await parse(c, z.object({ currentPassword: z.string().max(256).optional() }));
    const refused = await reauth(c, given?.currentPassword);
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
      authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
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
    const body = await parse(c, challengeResponse);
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
          createdAt: new Date(),
        })
        .run();
    } catch {
      return bad(c);
    }
    return c.body(null, 204);
  });

  // Passwort ersetzen (angemeldet + CSRF + Re-Auth); beendet alle Sitzungen und startet eine neue.
  r.put("/password", authed, async (c) => {
    const body = await parse(
      c,
      z.object({ password: newPassword, currentPassword: z.string().max(256).optional() }),
    );
    if (!body) return bad(c);
    const refused = await reauth(c, body.currentPassword);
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
        db.insert(passwordReset)
          .values({
            id: sha256(token),
            ownerId: o.id,
            expiresAt: new Date(now + RESET_TTL_MS),
            createdAt: new Date(now),
          })
          .run();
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

/** Ersetzt (oder legt an) das Passwort-Credential; alte Sitzungen räumt der Aufrufer ab. */
function setPassword(db: Pick<Db, "delete" | "insert">, ownerId: string, hash: string) {
  db.delete(credential)
    .where(and(eq(credential.ownerId, ownerId), eq(credential.type, "password")))
    .run();
  db.insert(credential)
    .values({ id: randomUUID(), ownerId, type: "password", secret: hash, createdAt: new Date() })
    .run();
}
