import { and, inArray } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import type { Env } from "@hysocial/config";
import { mediaFile, type Db, type media } from "@hysocial/db";
import { csrfValid, currentSession, type SessionEnv } from "../session.ts";
import { signFile } from "./signing.ts";

type Media = typeof media.$inferSelect;
export type Vars = { Variables: { ownerId: string; sessionId: string } };

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const PAGE = 24;
/** Verwaltungsliste: 20 Einträge je Seite (Blättern mit Zurück und Weiter). */
export const ADMIN_PAGE = 20;

export const encodeCursor = (m: { createdAt: Date; id: string }) =>
  Buffer.from(`${m.createdAt.getTime()}_${m.id}`).toString("base64url");
export function decodeCursor(s: string) {
  const m = /^(\d{1,15})_([0-9a-f-]{36})$/.exec(Buffer.from(s, "base64url").toString());
  return m && UUID.test(m[2]!) ? { at: new Date(Number(m[1])), id: m[2]! } : null;
}

const PREVIEW = ["thumb", "poster", "cover"] as const;

/** Gemeinsame Bausteine der Medien- und Sammlungs-Routen: Anmeldung, Datei-Links (nur aus APP_URL), öffentliche Sicht. */
export function mediaViews(env: SessionEnv & Pick<Env, "APP_URL">, db: Db) {
  const base = new URL(env.APP_URL).origin; // Links nie aus dem Host-Header

  const authed = createMiddleware<Vars>(async (c, next) => {
    const s = currentSession(c, db, env);
    if (!s) return c.json({ error: "unauthorized" }, 401);
    if (c.req.method !== "GET" && !csrfValid(c, env, s.id)) return c.json({ error: "csrf" }, 403);
    c.set("ownerId", s.ownerId);
    c.set("sessionId", s.id);
    await next();
  });

  const fileUrl = (pid: string, variant: string, signed: boolean, passwordHash?: string | null) => {
    const url = `${base}/api/files/${pid}/${variant}`;
    if (!signed) return url;
    const q = signFile(env, pid, variant, Date.now(), undefined, passwordHash ?? "");
    return `${url}?exp=${q.exp}&sig=${q.sig}`;
  };
  /** Je Medium eine Vorschau-URL (thumb vor poster vor cover); die Datei-Route prüft die Rechte erneut. */
  function previews(rows: Media[]) {
    if (!rows.length) return new Map<string, string>();
    const files = db
      .select({ mediaId: mediaFile.mediaId, variant: mediaFile.variant })
      .from(mediaFile)
      .where(
        and(
          inArray(
            mediaFile.mediaId,
            rows.map((m) => m.id),
          ),
          inArray(mediaFile.variant, [...PREVIEW]),
        ),
      )
      .all();
    const out = new Map<string, string>();
    for (const m of rows) {
      const have = files.filter((f) => f.mediaId === m.id).map((f) => f.variant);
      const v = PREVIEW.find((p) => have.includes(p));
      if (v) out.set(m.id, fileUrl(m.publicId, v, false));
    }
    return out;
  }

  const publicView = (m: Media, previewUrl: string | null = null) => ({
    publicId: m.publicId,
    type: m.type,
    title: m.title,
    description: m.description,
    width: m.width,
    height: m.height,
    durationMs: m.durationMs,
    createdAt: m.createdAt,
    publishedAt: m.publishedAt,
    previewUrl,
  });

  return { authed, fileUrl, previews, publicView };
}
