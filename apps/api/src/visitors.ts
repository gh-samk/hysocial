import { createHmac, randomBytes } from "node:crypto";

const WINDOW_MS = 30 * 60_000;
const MAX_ENTRIES = 100_000;

/**
 * "Derselbe Besucher" für die Statistik, ohne ihn zu speichern: HMAC(Tagessalz, IP, User-Agent, Art, Beitrag) liegt nur
 * 30 Minuten im Arbeitsspeicher (Map mit Ablauf und Obergrenze). Das Salz ist zufällig je Prozessstart und wechselt
 * täglich (UTC); es und die Schlüssel kommen nie in DB, Logs oder Sicherungen. Ohne IP/User-Agent wird nicht
 * zusammengefasst. shortcut: je Prozess; bei mehreren API-Instanzen zählt jede für sich, bei Neustart beginnt das
 * Fenster neu. Ist die Map voll, fliegt der älteste Eintrag (dann zählt ein Besucher ausnahmsweise doppelt).
 */
export function createVisitorDedup() {
  const seen = new Map<string, number>(); // Schlüssel -> Ablaufzeit; Einfügereihenfolge = Ablaufreihenfolge
  let salt = randomBytes(32);
  let saltDay = "";

  /** true, wenn derselbe Besucher dieses Ziel im Fenster schon gezählt hat; sonst merkt es ihn und liefert false. */
  return function repeat(
    kind: string,
    targetId: string,
    visitor: { ip: string; ua: string },
    now: Date,
  ): boolean {
    const day = now.toISOString().slice(0, 10);
    if (day !== saltDay) {
      salt = randomBytes(32);
      saltDay = day;
      seen.clear(); // alte Schlüssel gehören zum alten Salz und wären ohnehin nie wieder treffbar
    }
    const t = now.getTime();
    for (const [k, exp] of seen) {
      if (exp > t) break;
      seen.delete(k);
    }
    const key = createHmac("sha256", salt)
      .update([visitor.ip, visitor.ua, kind, targetId].join("\0"))
      .digest("base64url");
    const exp = seen.get(key);
    if (exp !== undefined && exp > t) return true;
    seen.delete(key); // neu einreihen, damit die Reihenfolge nach Ablauf stimmt
    seen.set(key, t + WINDOW_MS);
    if (seen.size > MAX_ENTRIES) seen.delete(seen.keys().next().value!);
    return false;
  };
}
