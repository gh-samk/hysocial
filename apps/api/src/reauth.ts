import { and, eq } from "drizzle-orm";
import type { Context } from "hono";
import { credential, owner, session, type Db } from "@hysocial/db";
import { clientIp } from "./client-ip.ts";
import { busy, guard } from "./http.ts";
import { verifySecret } from "./password.ts";
import { clearFailures, recordFailure } from "./rate-limit.ts";

const IP_MAX = 20;
const ACCOUNT_MAX = 10;
const INFLIGHT_MAX = 5;
export const REAUTH_MS = 10 * 60_000;

export type AuthVars = { Variables: { ownerId: string; sessionId: string } };
type AuthCtx = Context<AuthVars>;
type Ctx = Parameters<typeof clientIp>[0];

/**
 * Zähler und Parallelitätsdeckel für Anmeldeprüfungen (Login, Recovery, Re-Auth teilen sich eine Instanz).
 * Semantik: Nur Fehlversuche zählen, und zwar synchron NACH der Prüfung (kein await zwischen Zählen und Ergebnis),
 * damit parallele korrekte Anmeldungen das Limit nicht verbrauchen. Gegen Floods mit argon2-Last begrenzt ein
 * Deckel die gleichzeitig laufenden Prüfungen je Schlüssel (IP, Konto); darüber gibt es 429, auch für korrekte
 * Anmeldungen. Folge: Ein Zähler kann bis ACCOUNT_MAX - 1 + INFLIGHT_MAX (14 statt 10) steigen,
 * das Limit also um höchstens INFLIGHT_MAX - 1 Versuche überschritten werden.
 * Erfolg setzt den Konto-Zähler zurück. shortcut: Deckel nur im Prozessspeicher, bei mehreren API-Instanzen
 * je Instanz.
 */
export function createAuthGate(db: Db) {
  const inflight = new Map<string, number>();
  const keysFor = (c: Ctx, mail?: string) => {
    const ip = `auth:ip:${clientIp(c)}`;
    return mail ? [ip, `auth:acct:${mail}`] : [ip];
  };
  const limitsFor = (keys: string[]): [string, number][] =>
    keys.map((k) => [k, k.startsWith("auth:ip:") ? IP_MAX : ACCOUNT_MAX]);
  /** 429-Antwort bei erreichtem Limit oder Deckel, sonst eine Freigabefunktion (im finally aufrufen). */
  const enter = (c: Ctx, keys: string[]) => {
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
  return { keysFor, limitsFor, enter, succeed };
}

export type AuthGate = ReturnType<typeof createAuthGate>;

/**
 * Re-Auth für sensible Aktionen (Passwort ändern, Passkey hinzufügen, Codes neu, Zugang entfernen), damit eine
 * gestohlene Session allein nicht reicht: Wer ein Passwort hat, muss es erneut angeben (gleiche Zähler wie beim
 * Login). Wer keins hat (nur Passkey/Wiederherstellungscode), braucht eine Session, die höchstens 10 Minuten alt
 * ist, also frisch angemeldet. Liefert eine Fehlerantwort oder undefined.
 */
export function createReauth(db: Db, gate: AuthGate) {
  return async (c: AuthCtx, currentPassword: string | undefined) => {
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
    const keys = gate.keysFor(c, o.email);
    const exit = gate.enter(c, keys);
    if (typeof exit !== "function") return exit;
    try {
      if (!(await verifySecret(cred.secret, currentPassword))) {
        recordFailure(db, keys);
        return c.json({ error: "reauth" }, 403);
      }
      gate.succeed(keys);
      return undefined;
    } finally {
      exit();
    }
  };
}
