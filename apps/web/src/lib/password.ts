/** Mindestlänge ist die einzige Regel (Server: apps/api/src/http.ts newPassword); die Stärke ist nur ein Hinweis. */
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 256;

export type Strength = 0 | 1 | 2 | 3 | 4;

/**
 * 0 leer, 1 zu kurz (unter 12 Zeichen), 2 schwach (eine Zeichenklasse), 3 okay,
 * 4 stark (ab 16 Zeichen und drei Klassen oder ab 14 und vier Klassen).
 */
export function passwordStrength(value: string): Strength {
  if (!value) return 0;
  const chars = [...value];
  if (chars.length < PASSWORD_MIN) return 1;
  const classes = [/[a-zäöüß]/, /[A-ZÄÖÜ]/, /\d/, /[^A-Za-z0-9äöüÄÖÜß]/].filter((r) =>
    r.test(value),
  ).length;
  if (classes <= 1) return 2;
  if ((chars.length >= 16 && classes >= 3) || (chars.length >= 14 && classes === 4)) return 4;
  return 3;
}

/** Zustand des Paars: Abgleich erst, wenn das zweite Feld etwas enthält; speichern nur ab 12 Zeichen und bei Übereinstimmung. */
export function passwordPair(value: string, confirm: string) {
  const match = confirm === "" ? null : confirm === value;
  const length = [...value].length;
  return { match, ok: length >= PASSWORD_MIN && length <= PASSWORD_MAX && match === true };
}
