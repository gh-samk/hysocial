import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, open, rm, statfs, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { aiActivity, job, media, mediaTag, type Db } from "@hysocial/db";
import { publicId } from "../media/domain.ts";
import { UUID } from "../media/shared.ts";
import { normalizeTags } from "../share/domain.ts";
import { titleFrom, uploadDir, type UploadsEnv } from "../uploads.ts";
import { ToolError } from "./errors.ts";
import type { AiToken } from "./tokens.ts";

type Type = (typeof media.$inferSelect)["type"];
export type McpUploadEnv = Pick<UploadsEnv, "APP_URL" | "DATA_DIR" | "MAX_UPLOAD_MB">;

export const SMALL_MAX_BYTES = 5 * 1024 * 1024;
export const PENDING_TTL_MS = 15 * 60_000;
export const UPLOADS_PER_DAY = 20;
export const PENDING_MAX = 5;

export type MetaIn = {
  title?: string;
  description?: string;
  tags?: string[];
  season?: number;
  episode?: number;
  explicit?: boolean;
};

/** Grobe Erkennung aus den ersten Bytes; die endgültige Prüfung macht der Worker (sharp/ffprobe) wie bei jedem Upload. */
export function sniff(b: Buffer): "image" | "av" | null {
  if (b.length < 12) return null;
  const at = (off: number, s: string) => b.toString("latin1", off, off + s.length) === s;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image";
  if (at(1, "PNG\r\n") && b[0] === 0x89) return "image";
  if (at(0, "GIF8") || at(0, "II*\0") || at(0, "MM\0*")) return "image";
  if (at(0, "RIFF") && at(8, "WEBP")) return "image";
  if (at(4, "ftyp"))
    return /^(avif|avis|heic|heix|mif1|msf1)/.test(b.toString("latin1", 8, 12)) ? "image" : "av";
  if (at(0, "RIFF") && (at(8, "WAVE") || at(8, "AVI "))) return "av";
  if (b.readUInt32BE(0) === 0x1a45dfa3 || at(0, "OggS") || at(0, "ID3") || at(0, "fLaC"))
    return "av";
  if (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0) return "av"; // MP3/AAC-Rahmen
  return null;
}
const fits = (type: Type, kind: ReturnType<typeof sniff>) =>
  kind === (type === "image" ? "image" : "av");

/** Tags und Podcast-Felder prüfen (wie PATCH /api/media/:id); wirft bei Fehlern. */
export function checkMeta(type: Type, m: MetaIn) {
  const tags = m.tags === undefined ? [] : normalizeTags(m.tags);
  if (tags === null || (type !== "podcast" && (m.season || m.episode || m.explicit)))
    throw new ToolError("invalid_arguments");
  return tags;
}

/** Werkzeuge, die ins Tageslimit zählen (erfolgreiche Aufrufe im Aktivitätsprotokoll). */
export const QUOTA_TOOLS = ["upload_media_small", "upload_media_start", "create_note"];
const held = new Map<string, number>(); // laufende Aufrufe je Schlüssel, deren Protokollzeile noch fehlt

/**
 * Höchstens UPLOADS_PER_DAY neue Beiträge (Medien und Notizen) je Schlüssel in 24 Stunden. Gezählt wird im Aktivitätsprotokoll
 * (erfolgreiche Anlege-Aufrufe), nicht in den Beitragstabellen: Löschen eigener Entwürfe umgeht das Limit so nicht.
 * Der Platz wird synchron vor dem ersten await reserviert (parallele Aufrufe), releaseQuota gibt ihn nach dem Protokollieren frei.
 */
export function reserveQuota(db: Db, token: AiToken) {
  const n = db
    .select({ n: sql<number>`count(*)` })
    .from(aiActivity)
    .where(
      and(
        eq(aiActivity.tokenId, token.id),
        eq(aiActivity.result, "ok"),
        inArray(aiActivity.tool, QUOTA_TOOLS),
        gte(aiActivity.at, new Date(Date.now() - 86_400_000)),
      ),
    )
    .get()!.n;
  const open = held.get(token.id) ?? 0;
  if (n + open >= UPLOADS_PER_DAY) throw new ToolError("daily_upload_limit", true);
  held.set(token.id, open + 1);
}

export function releaseQuota(token: AiToken) {
  const open = (held.get(token.id) ?? 1) - 1;
  if (open > 0) held.set(token.id, open);
  else held.delete(token.id);
}

/** Platz im Datenordner: bei knappem Speicher (Datei plus 512 MB Reserve) lehnt der Agent-Upload ab, wie beim Import. */
async function checkSpace(env: McpUploadEnv, size: number) {
  const s = await statfs(env.DATA_DIR).catch(() => null);
  if (s && s.bavail * s.bsize < size + 512 * 1024 * 1024) throw new ToolError("no_space", true);
}

/** Legt das Medium immer als Entwurf an: privat, created_via "ai", Schlüssel vermerkt. */
function insertDraft(
  db: Db,
  token: AiToken,
  o: {
    id: string;
    type: Type;
    filename: string;
    size: number;
    m: MetaIn;
    tags: string[];
    status: "uploading" | "processing";
  },
) {
  const now = new Date();
  const publicIdValue = publicId();
  db.transaction((tx) => {
    tx.insert(media)
      .values({
        id: o.id,
        ownerId: token.ownerId,
        publicId: publicIdValue,
        type: o.type,
        title: o.m.title ?? titleFrom(o.filename),
        description: o.m.description ?? "",
        visibility: "private",
        status: o.status,
        sizeBytes: o.size,
        season: o.m.season ?? null,
        episode: o.m.episode ?? null,
        explicit: o.m.explicit ?? false,
        createdVia: "ai",
        createdByTokenId: token.id,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    if (o.tags.length)
      tx.insert(mediaTag)
        .values(o.tags.map((tag) => ({ mediaId: o.id, ownerId: token.ownerId, tag })))
        .run();
    if (o.status === "processing") enqueue(tx, token.ownerId, o.id, now);
  });
  return { id: o.id, publicId: publicIdValue };
}

const enqueue = (tx: Pick<Db, "insert">, ownerId: string, mediaId: string, now: Date) =>
  tx
    .insert(job)
    .values({ id: randomUUID(), ownerId, mediaId, kind: "process", runAfter: now, createdAt: now })
    .run();

/** Kleine Datei direkt im Aufruf: dieselbe Pipeline wie bei jedem Upload (Datei in den Upload-Ordner, Job für den Worker). */
export async function uploadSmall(
  env: McpUploadEnv,
  db: Db,
  token: AiToken,
  a: MetaIn & { type: Type; filename: string; dataBase64: string },
) {
  const maxBytes = Math.min(SMALL_MAX_BYTES, env.MAX_UPLOAD_MB * 1024 * 1024);
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(a.dataBase64) || a.dataBase64.length % 4 !== 0)
    throw new ToolError("invalid_arguments");
  const padding = a.dataBase64.endsWith("==") ? 2 : a.dataBase64.endsWith("=") ? 1 : 0;
  const size = (a.dataBase64.length / 4) * 3 - padding;
  if (size > maxBytes) throw new ToolError("too_large", true);
  if (size < 12) throw new ToolError("unsupported_format");
  const data = Buffer.from(a.dataBase64, "base64");
  if (!fits(a.type, sniff(data))) throw new ToolError("unsupported_format");
  const tags = checkMeta(a.type, a);
  await checkSpace(env, size);
  const id = randomUUID();
  const path = join(uploadDir(env), id);
  await mkdir(uploadDir(env), { recursive: true });
  await writeFile(path, data, { flag: "wx", mode: 0o600 });
  try {
    const row = insertDraft(db, token, {
      id,
      type: a.type,
      filename: a.filename,
      size,
      m: a,
      tags,
      status: "processing",
    });
    return { ...row, size };
  } catch (e) {
    await rm(path, { force: true });
    throw e;
  }
}

/** Schritt 1 des großen Uploads: Zeile im Zustand "uploading"; der Agent schickt die Bytes danach per PUT an uploadUrl. */
export async function uploadStart(
  env: McpUploadEnv,
  db: Db,
  token: AiToken,
  a: { type: Type; filename: string; size: number },
) {
  if (a.size > env.MAX_UPLOAD_MB * 1024 * 1024) throw new ToolError("too_large", true);
  await checkSpace(env, a.size);
  const pending = db
    .select({ n: sql<number>`count(*)` })
    .from(media)
    .where(
      and(
        eq(media.createdByTokenId, token.id),
        eq(media.status, "uploading"),
        gte(media.createdAt, new Date(Date.now() - PENDING_TTL_MS)), // abgelaufene Adressen zählen nicht mehr
      ),
    )
    .get()!.n;
  if (pending >= PENDING_MAX) throw new ToolError("too_many_pending", true);
  const id = randomUUID();
  insertDraft(db, token, {
    id,
    type: a.type,
    filename: a.filename,
    size: a.size,
    m: {},
    tags: [],
    status: "uploading",
  });
  return {
    uploadId: id,
    uploadUrl: `${new URL(env.APP_URL).origin}/mcp/uploads/${id}`,
    method: "PUT",
    size: a.size,
    expiresInSeconds: PENDING_TTL_MS / 1000,
  };
}

const pendingOf = (db: Db, token: AiToken, id: string) =>
  UUID.test(id)
    ? db
        .select()
        .from(media)
        .where(
          and(
            eq(media.id, id),
            eq(media.createdByTokenId, token.id),
            eq(media.status, "uploading"),
          ),
        )
        .get()
    : undefined;

/** Schritt 3: Metadaten setzen und den Worker anstoßen; die Datei muss vollständig da sein. */
export async function uploadFinish(
  env: McpUploadEnv,
  db: Db,
  token: AiToken,
  a: MetaIn & { uploadId: string },
) {
  const m = pendingOf(db, token, a.uploadId);
  if (!m) throw new ToolError("not_found");
  const tags = checkMeta(m.type, a);
  const have = await open(join(uploadDir(env), m.id), "r").then(
    async (fh) => {
      const s = (await fh.stat()).size;
      await fh.close();
      return s;
    },
    () => -1,
  );
  if (have !== m.sizeBytes) throw new ToolError("upload_incomplete");
  const now = new Date();
  const done = db.transaction((tx) => {
    const r = tx
      .update(media)
      .set({
        status: "processing",
        title: a.title ?? m.title,
        description: a.description ?? m.description,
        season: a.season ?? m.season,
        episode: a.episode ?? m.episode,
        explicit: a.explicit ?? m.explicit,
        updatedAt: now,
      })
      .where(and(eq(media.id, m.id), eq(media.status, "uploading")))
      .run().changes;
    if (!r) return false; // der Worker hat den Upload inzwischen selbst übernommen
    if (tags.length)
      tx.insert(mediaTag)
        .values(tags.map((tag) => ({ mediaId: m.id, ownerId: m.ownerId, tag })))
        .run();
    enqueue(tx, m.ownerId, m.id, now);
    return true;
  });
  if (!done) throw new ToolError("not_found");
  return {
    id: m.id,
    publicId: m.publicId,
    status: "processing" as const,
    visibility: "private" as const,
  };
}

/** PUT /mcp/uploads/:id: genau die angekündigten Bytes, einmal, nur vom Schlüssel, der den Upload angelegt hat. */
export async function receiveUpload(
  env: McpUploadEnv,
  db: Db,
  token: AiToken,
  id: string,
  req: Request,
): Promise<{ status: 200 | 400 | 404 | 409; error?: string; bytes?: number }> {
  const m = pendingOf(db, token, id);
  if (!m || Date.now() - m.createdAt.getTime() > PENDING_TTL_MS)
    return { status: 404, error: "not_found" };
  if (req.headers.get("content-length") !== String(m.sizeBytes) || !req.body)
    return { status: 400, error: "invalid_length" };
  const path = join(uploadDir(env), m.id);
  let n = 0;
  const count = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      n += chunk.length;
      cb(n > m.sizeBytes! ? new Error("too_large") : null, chunk);
    },
  });
  try {
    await mkdir(uploadDir(env), { recursive: true });
    await pipeline(
      Readable.fromWeb(req.body as never),
      count,
      createWriteStream(path, { flags: "wx", mode: 0o600 }),
    );
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST")
      return { status: 409, error: "already_uploaded" };
    await rm(path, { force: true });
    return { status: 400, error: "invalid_length" };
  }
  const head = Buffer.alloc(32);
  let bytesRead: number;
  try {
    const fh = await open(path, "r");
    ({ bytesRead } = await fh.read(head, 0, 32, 0));
    await fh.close();
  } catch {
    return { status: 404, error: "not_found" }; // delete_media während des PUT
  }
  if (n !== m.sizeBytes || !fits(m.type, sniff(head.subarray(0, bytesRead)))) {
    await rm(path, { force: true });
    db.delete(media).where(eq(media.id, m.id)).run();
    return { status: 400, error: n === m.sizeBytes ? "unsupported_format" : "invalid_length" };
  }
  return { status: 200, bytes: n };
}
