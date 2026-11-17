import type { Context } from "hono";
import { getConnInfo } from "@hono/node-server/conninfo";

const PRIVATE = /^(::1|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|f[cd][0-9a-f]{2}:|fe80:)/i;

/**
 * Socket-Adresse; nur wenn sie von einem privaten Proxy (Caddy im Docker-Netz) stammt, zählt der
 * letzte X-Forwarded-For-Eintrag (den hängt der Proxy an, frühere Einträge sind fälschbar).
 */
export function clientIp(c: Context): string {
  let peer = "unknown";
  try {
    peer = getConnInfo(c).remote.address ?? "unknown";
  } catch {
    // kein Socket (z. B. app.request in Tests)
  }
  const norm = peer.replace(/^::ffff:/, "");
  const fwd = c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim();
  return PRIVATE.test(norm) && fwd ? fwd : norm;
}
