import { isLocale, pickLocale, type Locale } from "@hysocial/i18n";

const API_URL = process.env.API_URL ?? "http://127.0.0.1:3001";
const fallback: Locale = isLocale(process.env.DEFAULT_LOCALE) ? process.env.DEFAULT_LOCALE : "de";

export const SOURCE_URL = "https://github.com/gh-samk/hysocial";

type Ctx = { request: Request; url: URL };

/** ?lang= vor Browsersprache vor Instanz-Standard. Kein Cookie: die Wahl merkt sich der Browser in localStorage. */
export function localeOf({ request, url }: Ctx): Locale {
  const q = url.searchParams.get("lang");
  return isLocale(q) ? q : pickLocale(request.headers.get("accept-language"), fallback);
}

/** Serverseitiger API-Aufruf mit Cookie des Besuchers; null bei Netzfehler. */
async function api(path: string, cookie?: string | null): Promise<Response | null> {
  try {
    return await fetch(new URL(path, API_URL), {
      headers: cookie ? { cookie } : {},
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    return null;
  }
}

export type Me = { name: string; email: string; csrf: string };

/** "none" = nicht angemeldet, "error" = API nicht erreichbar oder 5xx. */
export async function getMe(request: Request): Promise<Me | "none" | "error"> {
  const res = await api("/api/auth/me", request.headers.get("cookie"));
  if (!res) return "error";
  if (res.status >= 500) return "error"; // API-Fehler ist keine abgelaufene Sitzung
  return res.ok ? ((await res.json()) as Me) : "none";
}

export async function setupNeeded(): Promise<boolean> {
  const res = await api("/api/setup-status");
  return res?.ok ? ((await res.json()) as { benoetigtSetup: boolean }).benoetigtSetup : false;
}

export async function resetAvailable(): Promise<boolean> {
  const res = await api("/api/auth/config");
  return res?.ok ? ((await res.json()) as { resetAvailable: boolean }).resetAvailable : false;
}

/** Für /admin: Weiterleitung zum Login ohne Sitzung; bei nicht erreichbarer API wird die Shell mit Fehlerhinweis gezeigt. */
export async function adminGuard(
  ctx: Ctx,
): Promise<{ redirect: string } | { locale: Locale; me: Me | null }> {
  const me = await getMe(ctx.request);
  const locale = localeOf(ctx);
  if (me === "none") {
    const had = /(^|;\s*)(__Host-)?session=/.test(ctx.request.headers.get("cookie") ?? "");
    return { redirect: `/login?lang=${locale}${had ? "&status=expired" : ""}` };
  }
  return { locale, me: me === "error" ? null : me };
}

/** Größtes erlaubtes Upload-Maß; die API erzwingt dasselbe aus MAX_UPLOAD_MB (Standard wie packages/config). */
export const maxUploadBytes = () => (Number(process.env.MAX_UPLOAD_MB) || 4096) * 1024 * 1024;

/** Öffentliche Adresse für Beitragslinks: APP_URL, nie der Host-Header (Plan E11); ohne APP_URL der eigene Ursprung. */
export const appOrigin = (url: URL) => {
  try {
    return new URL(process.env.APP_URL ?? "").origin;
  } catch {
    return url.origin;
  }
};

/** Abruf der Verwaltungs-API mit dem Cookie des Besuchers; status 0 = API nicht erreichbar, data nur bei 2xx. */
export async function adminGet<T>(
  request: Request,
  path: string,
): Promise<{ status: number; data: T | null }> {
  const res = await api(path, request.headers.get("cookie"));
  if (!res) return { status: 0, data: null };
  return { status: res.status, data: res.ok ? ((await res.json()) as T) : null };
}
