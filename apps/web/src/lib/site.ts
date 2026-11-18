import { isLocale, type Locale } from "@hysocial/i18n";

export type EmbedSite = {
  language: Locale;
  title: string;
  embedPolicy: "any" | "list" | "off";
  embedOrigins: string[];
};

/** Öffentliche Instanzdaten für Einbettung und Frame-Header; null, wenn die API nicht antwortet (Aufrufer fällt auf "verboten" zurück). */
export async function embedSite(): Promise<EmbedSite | null> {
  try {
    const res = await fetch(
      new URL("/api/public/site", process.env.API_URL ?? "http://127.0.0.1:3001"),
      { signal: AbortSignal.timeout(3000) },
    );
    if (!res.ok) return null;
    const s = (await res.json()) as Partial<EmbedSite>;
    const policy = s.embedPolicy;
    if (policy !== "any" && policy !== "list" && policy !== "off") return null;
    return {
      language: isLocale(s.language) ? s.language : "de",
      title: typeof s.title === "string" ? s.title : "",
      embedPolicy: policy,
      embedOrigins: Array.isArray(s.embedOrigins) ? s.embedOrigins : [],
    };
  } catch {
    return null;
  }
}
