import { randomInt, randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { recoveryCode, type Db } from "@hysocial/db";
import { hashSecret, verifySecret } from "./password.ts";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // ohne 0, O, 1, I
export const CODE_COUNT = 10;

/** Groß, nur Buchstaben/Ziffern: "abcd efgh-ijkl" und "ABCDEFGHIJKL" sind derselbe Code. */
export const normalizeCode = (input: string) => input.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Liefert Klartext-Codes (XXXX-XXXX-XXXX) und deren Hashes; der Klartext wird nirgends gespeichert. */
export async function generateCodes(count = CODE_COUNT) {
  const plain = Array.from({ length: count }, () => {
    const raw = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
  });
  const hashes = await Promise.all(plain.map((c) => hashSecret(normalizeCode(c))));
  return { plain, hashes };
}

/** Ersetzt alle Codes des Besitzers in einer Transaktion (alte sofort ungültig); liefert die neuen Klartext-Codes. */
export async function regenerateCodes(db: Db, ownerId: string) {
  const { plain, hashes } = await generateCodes(); // argon2 vor der Transaktion, sie bleibt kurz und synchron
  const now = new Date();
  db.transaction((tx) => {
    tx.delete(recoveryCode).where(eq(recoveryCode.ownerId, ownerId)).run();
    tx.insert(recoveryCode)
      .values(hashes.map((codeHash) => ({ id: randomUUID(), ownerId, codeHash, createdAt: now })))
      .run();
  });
  return plain;
}

/** Verbraucht einen passenden Code genau einmal (bedingtes UPDATE, race-sicher); liefert die Restanzahl oder null. */
export async function consumeRecoveryCode(db: Db, ownerId: string | undefined, input: string) {
  const code = normalizeCode(input);
  if (!ownerId) {
    // Zeitverhalten wie ein Konto mit allen Codes: gleich viele argon2-Vergleiche (nacheinander, wie unten).
    for (let i = 0; i < CODE_COUNT; i++) await verifySecret(undefined, code);
    return null;
  }
  const unused = () =>
    db
      .select()
      .from(recoveryCode)
      .where(and(eq(recoveryCode.ownerId, ownerId), isNull(recoveryCode.usedAt)))
      .all();
  let hit: { id: string } | undefined;
  // Alle prüfen, ohne Abkürzung: die Dauer verrät nicht, welcher Code passt.
  const rows = unused();
  for (const row of rows) {
    const ok = await verifySecret(row.codeHash, code);
    if (ok && !hit) hit = row;
  }
  // Verbrauchte Codes auffüllen: die Dauer verrät so nicht, wie viele Codes noch übrig sind.
  for (let i = rows.length; i < CODE_COUNT; i++) await verifySecret(undefined, code);
  if (!hit) return null;
  const done = db
    .update(recoveryCode)
    .set({ usedAt: new Date() })
    .where(and(eq(recoveryCode.id, hit.id), isNull(recoveryCode.usedAt)))
    .run();
  return done.changes === 1 ? unused().length : null;
}
