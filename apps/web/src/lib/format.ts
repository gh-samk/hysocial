const UNITS = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"] as const;

/** Dateigröße mit Einheit der Sprache (Intl), Basis 1024; ab MB eine Nachkommastelle. */
export function formatBytes(bytes: number, locale: string): string {
  let i = 0;
  let value = Math.max(0, bytes);
  while (value >= 1024 && i < UNITS.length - 1) {
    value /= 1024;
    i++;
  }
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: UNITS[i],
    unitDisplay: "short",
    maximumFractionDigits: i >= 2 ? 1 : 0,
  }).format(value);
}

/** Dauer als m:ss bzw. h:mm:ss, unabhängig von der Sprache. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

export const formatDate = (iso: string, locale: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(iso));

export const formatDateTime = (iso: string, locale: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(iso),
  );

/** Tweet-Zeit: Datum und Uhrzeit, DE `25.11.2026, 14:32`, EN `11/25/2026, 2:32 PM`. */
export const formatNoteTime = (iso: string, locale: string): string =>
  new Intl.DateTimeFormat(locale === "en" ? "en-US" : "de-DE", {
    day: "2-digit",
    month: locale === "en" ? "numeric" : "2-digit",
    year: "numeric",
    hour: locale === "en" ? "numeric" : "2-digit",
    minute: "2-digit",
    ...(locale === "en" ? {} : { hourCycle: "h23" as const }),
  }).format(new Date(iso));
