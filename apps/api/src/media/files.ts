import { Readable } from "node:stream";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Env } from "@hysocial/config";
import { media, mediaFile, type Db } from "@hysocial/db";
import { isVariant, type ByteRange, type Storage } from "@hysocial/storage";
import { currentSession, type SessionEnv } from "../session.ts";
import { visitorOf, type Stats } from "../stats.ts";
import { canView, PUBLIC_ID } from "./domain.ts";
import { enabledTypes } from "../share/profile.ts";
import { isBot } from "../ops/domain.ts";
import { verifyFile } from "./signing.ts";

export type FilesEnv = SessionEnv & Pick<Env, "APP_URL">;

const PRESIGN_SEC = 60;
const notFound = () =>
  new Response(JSON.stringify({ error: "not_found" }), {
    status: 404,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

/** Einzelner Bytebereich; null = kein/ungültiger/mehrfacher Header (dann ganze Datei), "unsatisfiable" = 416. */
export function parseRange(
  header: string | undefined,
  size: number,
): ByteRange | "unsatisfiable" | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let start: number;
  let end: number;
  if (m[1] === "") {
    const n = Number(m[2]); // Suffix: letzte n Bytes
    if (n === 0) return "unsatisfiable";
    start = Math.max(size - n, 0);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (!Number.isSafeInteger(start) || start >= size || start > end) return "unsatisfiable";
  return { start, end };
}

/** Einzige Stelle, die Dateien herausgibt. Alles Unzulässige antwortet gleich mit 404 (Existenz wird nicht verraten). */
export function fileRoutes(env: FilesEnv, db: Db, storage: Storage, stats?: Stats) {
  const r = new Hono();

  r.on(["GET", "HEAD"], "/:mediaId/:variant", async (c) => {
    const { mediaId, variant } = c.req.param();
    if (!PUBLIC_ID.test(mediaId) || !isVariant(variant)) return notFound();
    const m = db.select().from(media).where(eq(media.publicId, mediaId)).get();
    if (!m) return notFound();

    const s = currentSession(c, db, env);
    const signed = verifyFile(
      env,
      mediaId,
      variant,
      c.req.query(),
      Date.now(),
      m.passwordHash ?? "",
    );
    if (!canView(m, s ? { ownerId: s.ownerId } : null, signed)) return notFound();
    // Abgeschaltete Medienart: nur die Inhaberin sieht die Dateien noch (Vorschau in der Verwaltung).
    if (s?.ownerId !== m.ownerId && !enabledTypes(db).includes(m.type)) return notFound();
    // Das Original trägt Metadaten (z. B. GPS); es geht nur an den Besitzer, nie an Dritte (auch nicht signiert).
    if (variant === "original" && s?.ownerId !== m.ownerId) return notFound();

    const file = db
      .select()
      .from(mediaFile)
      .where(and(eq(mediaFile.mediaId, m.id), eq(mediaFile.variant, variant)))
      .get();
    if (!file) return notFound();

    const headers = new Headers({
      "content-type": file.mime,
      "accept-ranges": "bytes",
      // Nur anonyme Auslieferung öffentlicher Varianten darf zwischengespeichert werden; alles mit Sitzung nie.
      "cache-control":
        m.visibility === "public" && !s && variant !== "original"
          ? "public, max-age=300"
          : "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    });
    if (m.visibility !== "public") headers.set("x-robots-tag", "noindex");

    // Wiedergabe zählen: Embed-Seiten hängen ?e=1 an ihre Datei-URLs und zählen nie.
    // Bots, curl und Anfragen ohne User-Agent zählen nicht (wie bei Aufrufen); der User-Agent wird nur ausgewertet.
    const countPlay = () =>
      !isBot(c.req.header("user-agent")) &&
      stats?.count(
        "plays",
        {
          media: m,
          viewer: s ? { ownerId: s.ownerId } : null,
          unlocked: signed,
          embed: c.req.query("e") === "1",
          file: { variant, method: c.req.method, range: c.req.header("range") },
        },
        new Date(),
        visitorOf(c), // derselbe Besucher zählt je Beitrag nur einmal in 30 Minuten
      );

    if (storage.presignGet) {
      countPlay(); // gleiche Regeln wie unten; weitere Range-Anfragen gehen direkt an S3 und bleiben ungezählt
      headers.set("cache-control", "private, no-store"); // Weiterleitungen nie zwischenspeichern
      headers.set("location", await storage.presignGet(file.storageKey, PRESIGN_SEC, file.mime));
      return new Response(null, { status: 302, headers });
    }

    const stat = await storage.stat(file.storageKey);
    if (!stat) return notFound();
    const range = parseRange(c.req.header("range"), stat.size);
    if (range === "unsatisfiable") {
      headers.set("content-range", `bytes */${stat.size}`);
      return new Response(null, { status: 416, headers });
    }
    const start = range?.start ?? 0;
    const end = range?.end ?? stat.size - 1;
    headers.set("content-length", String(stat.size === 0 ? 0 : end - start + 1));
    if (range) headers.set("content-range", `bytes ${start}-${end}/${stat.size}`);
    const status = range ? 206 : 200;
    if (c.req.method === "HEAD" || stat.size === 0) return new Response(null, { status, headers });

    const got = await storage.get(file.storageKey, range ?? undefined);
    if (!got) return notFound();
    countPlay();
    return new Response(Readable.toWeb(got.stream) as ReadableStream, { status, headers });
  });

  return r;
}
