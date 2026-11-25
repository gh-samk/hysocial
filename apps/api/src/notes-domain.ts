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

// Tag-Zeichen sind nur in Flaggen-Sequenzen (Schwarze Flagge + Tags + Abschluss, z. B. Schottland) zulässig.
const FLAG_TAGS = /\u{1F3F4}[\u{E0020}-\u{E007E}]+\u{E007F}/gu;
const ANY_TAG = /[\u{E0000}-\u{E007F}]/u;
// Zeichen ohne Anzeige: Leerraum, Format-Zeichen (Cf, auch ZWJ) und Hangul-Füller.
const INVISIBLE = /[\p{White_Space}\p{Cf}\u115F\u1160\u3164\uFFA0]/gu;

/** Kurzbeitrag prüfen: NFC, getrimmt, mindestens ein sichtbares Zeichen, 1 bis 200 Unicode-Zeichen (Codepunkte, nicht UTF-16), höchstens 6 Zeilen. Sonst null. */
export function normalizeNote(input: string): string | null {
  const s = input.replace(/\r\n?/g, "\n").normalize("NFC").trim();
  if (ANY_TAG.test(s.replace(FLAG_TAGS, "")) || !s.replace(INVISIBLE, "")) return null;
  const chars = [...s];
  if (chars.length < 1 || chars.length > NOTE_MAX_CHARS) return null;
  if (chars.some((ch) => forbidden(ch.codePointAt(0)!)) || s.split("\n").length > NOTE_MAX_LINES)
    return null;
  return s;
}
