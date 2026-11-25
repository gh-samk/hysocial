export const NOTE_MAX_CHARS = 200;
export const NOTE_MAX_LINES = 6;

// Verboten: Steuerzeichen (C0, DEL, C1) außer \n, Zeilen-/Absatztrenner und Bidi-Steuerzeichen. Text bleibt Klartext.
const forbidden = (cp: number) =>
  (cp < 0x20 && cp !== 0x0a) ||
  (cp >= 0x7f && cp <= 0x9f) ||
  cp === 0x2028 ||
  cp === 0x2029 ||
  (cp >= 0x202a && cp <= 0x202e) ||
  (cp >= 0x2066 && cp <= 0x2069);

/** Kurzbeitrag prüfen: getrimmt, 1 bis 200 Unicode-Zeichen (Codepunkte, nicht UTF-16), höchstens 6 Zeilen. Sonst null. */
export function normalizeNote(input: string): string | null {
  const s = input.replace(/\r\n?/g, "\n").trim();
  const chars = [...s];
  if (chars.length < 1 || chars.length > NOTE_MAX_CHARS) return null;
  if (chars.some((ch) => forbidden(ch.codePointAt(0)!)) || s.split("\n").length > NOTE_MAX_LINES)
    return null;
  return s;
}
