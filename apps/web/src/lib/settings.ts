import type { EditError } from "./media.ts";

/** Farbwelten wie `themes` in packages/db (die API prüft dieselbe Liste); `standard` ist der Rückfall. */
export const THEMES = ["standard", "warm", "kontrast"] as const;
export type Theme = (typeof THEMES)[number];
export const parseTheme = (v: unknown): Theme | undefined => THEMES.find((t) => t === v);

/** Grenze wie PATCH /api/settings/site (apps/api/src/share/profile.ts). */
export const NAME_MAX = 120;

export type InstanceValues = {
  title: string;
  language: "de" | "en";
  theme: Theme;
  statsEnabled: boolean;
  notesEnabled: boolean;
  autoplay: boolean;
};

export const validateName = (v: string): EditError | null =>
  !v.trim()
    ? { key: "account.errorNameRequired" }
    : v.trim().length > NAME_MAX
      ? { key: "account.errorNameLong", params: { max: NAME_MAX } }
      : null;

/** Nur geänderte Felder (Titel getrimmt); leer, wenn nichts zu speichern ist. */
export function sitePatch(saved: InstanceValues, now: InstanceValues): Partial<InstanceValues> {
  const next = { ...now, title: now.title.trim() };
  return Object.fromEntries(
    (Object.keys(saved) as (keyof InstanceValues)[])
      .filter((k) => saved[k] !== next[k])
      .map((k) => [k, next[k]]),
  );
}
