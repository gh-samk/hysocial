import { and, eq } from "drizzle-orm";
import type { Context } from "hono";
import { credential, owner, session, type Db } from "@hysocial/db";
import { clientIp } from "./client-ip.ts";
import { busy, guard } from "./http.ts";
import { verifySecret } from "./password.ts";
import { clearFailures, recordFailure } from "./rate-limit.ts";

// Grenzen je Schlüsselart. Nur IP, IP+Konto und Sitzung sperren hart; das Konto allein (acct) ist ein weiches
// Limit, das nur den Passwort-Login trifft (nie Passkey, Recovery oder Re-Auth), damit Fremde den Besitzer nicht aussperren.
const MAX: Record<string, number> = {
  "auth:ip:": 20,
  "auth:ipacct:": 10,
  "auth:acct:": 50,
  "reauth:sess:": 10,
};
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
 * Anmeldungen. Folge: Ein Zähler kann sein Limit um höchstens INFLIGHT_MAX - 1 Versuche überschreiten.
 * Erfolg setzt die Konto-/Sitzungs-Zähler zurück. shortcut: Deckel nur im Prozessspeicher, bei mehreren API-Instanzen
 * je Instanz.
 */
export function createAuthGate(db: Db) {
  const inflight = new Map<string, number>();
  /** Passwort-Login: IP, IP+Konto, weiches Konto-Limit. Ohne mail (Recovery, Passkey) nur die IP. */
  const keysFor = (c: Ctx, mail?: string) => {
    const ip = clientIp(c);
    return mail
      ? [`auth:ip:${ip}`, `auth:ipacct:${ip}:${mail}`, `auth:acct:${mail}`]
      : [`auth:ip:${ip}`];
  };
  /** Re-Auth: IP und Sitzung, nie das Konto. */
  const reauthKeysFor = (c: Ctx, sessionId: string) => [
    `auth:ip:${clientIp(c)}`,
    `reauth:sess:${sessionId}`,
  ];
  const limitsFor = (keys: string[]): [string, number][] =>
    keys.map((k) => [k, MAX[Object.keys(MAX).find((p) => k.startsWith(p))!]!]);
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
  /** Erfolg setzt alle Schlüssel außer der IP zurück (der erste). */
  const succeed = (keys: string[]) => {
    for (const k of keys.slice(1)) clearFailures(db, k);
  };
  return { keysFor, reauthKeysFor, limitsFor, enter, succeed };
}

export type AuthGate = ReturnType<typeof createAuthGate>;

/**
 * Re-Auth für sensible Aktionen (Passwort ändern, Passkey hinzufügen, Codes neu, Zugang entfernen), damit eine
 * gestohlene Session allein nicht reicht: Wer ein Passwort hat, muss es erneut angeben (Zähler je Sitzung und IP, nicht je Konto).
 * Ausnahme `recovery`: Passwort setzen, Passkey hinzufügen und Codes neu gelten nach einem Login per Wiederherstellungscode
 * (höchstens 10 Minuten alt) als Re-Auth, sonst wäre ein vergessenes Passwort nicht zu beheben. Wer keins hat (nur Passkey/Wiederherstellungscode), braucht eine Session, die höchstens 10 Minuten alt
 * ist, also frisch angemeldet. Liefert eine Fehlerantwort oder undefined.
 */
export function createReauth(db: Db, gate: AuthGate) {
  return async (
    c: AuthCtx,
    currentPassword: string | undefined,
    opts: { recovery?: boolean } = {},
  ) => {
    const o = db
      .select()
      .from(owner)
      .where(eq(owner.id, c.get("ownerId")))
      .get()!;
    const s = db
      .select()
      .from(session)
      .where(eq(session.id, c.get("sessionId")))
      .get();
    const fresh = s !== undefined && Date.now() - s.createdAt.getTime() <= REAUTH_MS;
    if (opts.recovery && fresh && s.method === "recovery") return undefined;
    const cred = db
      .select()
      .from(credential)
      .where(and(eq(credential.ownerId, o.id), eq(credential.type, "password")))
      .get();
    if (!cred) return fresh ? undefined : c.json({ error: "reauth" }, 403);
    if (!currentPassword) return c.json({ error: "reauth" }, 403);
    const keys = gate.reauthKeysFor(c, c.get("sessionId"));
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

/**
 * Re-Auth mit dem Passwort aus dem Header x-reauth-password. Header tragen nur Latin-1: der Client sendet das Passwort
 * UTF-8-percent-kodiert. Ungültige Kodierung = 403, nie 500.
 */
export const headerReauth = (reauth: ReturnType<typeof createReauth>) => (c: Context<AuthVars>) => {
  const raw = c.req.header("x-reauth-password");
  let p: string | undefined;
  try {
    p = raw ? decodeURIComponent(raw) : undefined;
  } catch {
    return c.json({ error: "reauth" }, 403);
  }
  return reauth(c, p && p.length <= 256 ? p : undefined);
};
