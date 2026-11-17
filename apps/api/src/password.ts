import { hash, verify } from "@node-rs/argon2";

// Algorithm.Argon2id = 2; @node-rs/argon2 nutzt Argon2id als Standard, hier explizit.
const opts = { algorithm: 2 } as const;

export const hashSecret = (plain: string) => hash(plain, opts);

// Beim Modulstart berechnet, damit der erste unbekannte Login nicht länger dauert als spätere.
const dummy = hashSecret("dummy-for-timing");

/** Verifiziert gegen den Hash; ohne Hash (unbekanntes Konto) läuft ein Dummy-Vergleich gleicher Dauer. */
export async function verifySecret(stored: string | undefined, plain: string): Promise<boolean> {
  if (stored) return verify(stored, plain).catch(() => false);
  await verify(await dummy, plain).catch(() => false);
  return false;
}
