import de from "./de.json" with { type: "json" };
import en from "./en.json" with { type: "json" };

export const locales = ["de", "en"] as const;
export type Locale = (typeof locales)[number];

type Paths<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}`;
}[keyof T & string];
export type Key = Paths<typeof de>;

export const messages: Record<Locale, typeof de> = { de, en };

export const isLocale = (v: unknown): v is Locale => locales.includes(v as Locale);

/** Erste unterstützte Sprache aus Accept-Language (nach q sortiert), sonst der Instanz-Standard. */
export function pickLocale(acceptLanguage: string | null | undefined, fallback: Locale): Locale {
  const ranked = (acceptLanguage ?? "")
    .split(",")
    .map((part) => {
      const [tag = "", q] = part.trim().split(/;\s*q=/);
      return { lang: tag.slice(0, 2).toLowerCase(), q: q === undefined ? 1 : Number(q) };
    })
    .filter((x) => x.q > 0)
    .sort((a, b) => b.q - a.q);
  return (ranked.find((x) => isLocale(x.lang))?.lang as Locale | undefined) ?? fallback;
}

/** Übersetzer für eine Sprache; {platzhalter} werden ersetzt, ein unbekannter Schlüssel liefert den Schlüssel. */
export function createT(locale: Locale) {
  return (key: Key, params: Record<string, string | number> = {}): string => {
    let node: unknown = messages[locale];
    for (const part of key.split(".")) node = (node as Record<string, unknown> | undefined)?.[part];
    if (typeof node !== "string") return key;
    return node.replace(/\{(\w+)\}/g, (m, name: string) => String(params[name] ?? m));
  };
}
