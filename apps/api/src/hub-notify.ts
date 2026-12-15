import { createHmac, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Env } from "@hysocial/config";
import { organisation, type Db } from "@hysocial/db";

export type HubEnv = Partial<
  Pick<Env, "ORGANISATION_TOKEN" | "ORGANISATION_SIGNING_KEY" | "ORGANISATION_NOTIFY_URL">
>;

/** Kopfzeile der signierten Änderungsmeldung (und der signierten Antwort bei der Vertragsprüfung). */
export const SIGNATURE_HEADER = "X-Organisation-Signature";
/** Kennung, die bei der Vertragsprüfung an die Stelle der Instanz-Kennung tritt. */
export const CONTRACT_CHECK_SUBJECT = "contract-check";

/** Ohne Token gibt es den Vertrag nicht: HySocial läuft dann eigenständig (loadEnv verlangt alle drei oder keins). */
export const hubTokenSet = (env: HubEnv) => !!env.ORGANISATION_TOKEN;
export const hubConnected = (env: HubEnv) =>
  !!env.ORGANISATION_TOKEN && !!env.ORGANISATION_SIGNING_KEY && !!env.ORGANISATION_NOTIFY_URL;

/** `t=<Unix-Sekunden>,n=<Nonce>,v1=<HMAC-SHA256 hex>` über `<t>.<n>.<subject>` (docs/eigene-app-anbinden.md, Abschnitt 4 in saas-instant). */
export function signatureHeader(
  key: string,
  subject: string,
  nonce: string = randomUUID(),
  now = Date.now(),
) {
  const t = Math.floor(now / 1000);
  const v1 = createHmac("sha256", key).update(`${t}.${nonce}.${subject}`, "utf8").digest("hex");
  return `t=${t},n=${nonce},v1=${v1}`;
}

/** Wartezeit bis zum nächsten Versuch nach dem n-ten Fehlschlag: 1 Minute, 10 Minuten, 1 Stunde, danach stündlich. */
export const retryDelayMs = (attempts: number) =>
  [60_000, 600_000, 3_600_000][attempts - 1] ?? 3_600_000;

export type HubNotify = ReturnType<typeof createHubNotify>;

/**
 * Meldet saas-instant „meine Organisationsdaten haben sich geändert“: ein signierter POST ohne Daten; saas-instant holt den
 * Stand danach selbst per GET. Scheitert die Zustellung, steht sie in der Tabelle `organisation` (notify_*) und wird nach 1 Minute,
 * 10 Minuten, 1 Stunde und danach stündlich wiederholt, auch nach einem Neustart (`resume`). Ohne ORGANISATION_* passiert nichts.
 * Aufrufer lassen die Zusage los (`void`): ein Fehler darf das Speichern nie behindern.
 */
export function createHubNotify(env: HubEnv, db: Db) {
  let timer: NodeJS.Timeout | undefined;

  const pending = () =>
    db.select().from(organisation).where(eq(organisation.id, 1)).get() ?? {
      notifyAttempts: 0,
      notifyNextAt: null,
    };
  const remember = (attempts: number, nextAt: Date | null) =>
    db
      .insert(organisation)
      .values({ id: 1, notifyAttempts: attempts, notifyNextAt: nextAt })
      .onConflictDoUpdate({
        target: organisation.id,
        set: { notifyAttempts: attempts, notifyNextAt: nextAt },
      })
      .run();

  /** Ein einziger Zeitgeber, der unref'd ist: er hält den Prozess nicht am Leben. */
  function arm(nextAt: Date) {
    clearTimeout(timer);
    timer = setTimeout(() => void notify(true), Math.max(0, nextAt.getTime() - Date.now()));
    timer.unref();
  }

  async function send(): Promise<boolean> {
    let url: URL;
    try {
      url = new URL(env.ORGANISATION_NOTIFY_URL!);
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
    } catch {
      console.warn("ORGANISATION_NOTIFY_URL ist ungültig, saas-instant wird nicht benachrichtigt.");
      return false;
    }
    const subject = url.pathname.split("/").filter(Boolean).pop() ?? "";
    try {
      // Frische Nonce je Versuch; keine Weiterleitung (die Signatur gilt nur für diese Adresse)
      const r = await fetch(url, {
        method: "POST",
        headers: { [SIGNATURE_HEADER]: signatureHeader(env.ORGANISATION_SIGNING_KEY!, subject) },
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
      });
      if (r.ok) return true;
      console.warn(`Änderungsmeldung an saas-instant: Status ${r.status}`);
    } catch (e) {
      console.warn("Änderungsmeldung an saas-instant gescheitert:", (e as Error).name);
    }
    return false;
  }

  /** `retry`: der Aufruf kommt vom Zeitgeber. Nur solche Versuche zählen; beim Speichern wird sofort gesendet, eine vorhandene Vormerkung bleibt unverändert. */
  async function notify(retry = false): Promise<void> {
    if (!hubConnected(env)) return;
    try {
      const before = pending().notifyAttempts;
      if (await send()) {
        clearTimeout(timer);
        if (before > 0) remember(0, null);
        return;
      }
      if (!retry && before > 0) return;
      const attempts = before + 1;
      const nextAt = new Date(Date.now() + retryDelayMs(attempts));
      remember(attempts, nextAt);
      arm(nextAt);
    } catch (e) {
      console.warn("Änderungsmeldung konnte nicht vorgemerkt werden:", (e as Error).name);
    }
  }

  /** Beim Start: eine vorgemerkte, nicht zugestellte Meldung weiter versuchen. */
  function resume() {
    const p = pending();
    if (p.notifyAttempts > 0 && hubConnected(env)) arm(p.notifyNextAt ?? new Date());
  }

  return { notify, resume };
}
