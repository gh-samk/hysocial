import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { eq } from "drizzle-orm";
import { ArchiveError, readArchive, type Manifest } from "@hysocial/archive";
import {
  collection,
  collectionItem,
  instanceProfile,
  job,
  media,
  mediaTag,
  note,
  type Db,
} from "@hysocial/db";
import { publicId as newPublicId } from "../media/domain.ts";
import { normalizeNote } from "../notes-domain.ts";
import { parseTheme } from "./domain.ts";
import { CATEGORIES } from "../share/profile.ts";
import { normalizeTags, parseEmbedOrigins } from "../share/domain.ts";
import { uploadDir } from "../uploads.ts";

export class SpaceError extends Error {}

export type ImportReport = {
  media: number;
  skipped: number;
  collections: number;
  notes: number;
  settingsApplied: boolean;
  /** Medien/Sammlungen/Kurzbeiträge, deren publicId schon vergeben war und neu gewürfelt wurde. */
  renamed: number;
};

export type ImportOpts = {
  db: Db;
  ownerId: string;
  dataDir: string;
  maxFileBytes: number;
  maxTotalBytes: number;
  applySettings: boolean;
};

const STALE_MS = 24 * 3600_000;

/** Fachliche Prüfung über das Schema hinaus; Fehler = ungültiges Manifest, bevor eine Datei geschrieben wird. */
function prepare(m: Manifest) {
  const tags = m.media.map((x) => normalizeTags(x.tags));
  if (tags.includes(null)) throw new ArchiveError("manifest", "Ungültiges Tag");
  const origins = m.settings && parseEmbedOrigins(m.settings.embedOrigins);
  if (m.settings && !origins) throw new ArchiveError("manifest", "Ungültige Einbettungs-Ursprünge");
  if (m.settings?.theme !== undefined && !parseTheme(m.settings.theme))
    throw new ArchiveError("manifest", "Ungültiges Theme");
  const notes = m.notes.map((n) => normalizeNote(n.body));
  if (notes.includes(null)) throw new ArchiveError("manifest", "Ungültiger Kurzbeitrag");
  return { notes: notes as string[], tags: tags as string[][], origins: origins ?? [] };
}

/**
 * Liest ein Archiv additiv ein. Dateien landen erst in `tmp/import/<uuid>/`, werden gegen Größe und SHA-256 geprüft
 * und nach dem fehlerfreien Ende des Stroms in den Upload-Ordner des Workers verschoben, danach legt eine
 * Transaktion Medien (`processing`), Jobs, Tags, Sammlungen und (optional) Einstellungen an. Der Worker prüft den
 * Inhalt (Probe), erzeugt die Varianten und füllt den Suchindex beim Übergang zu `ready` (nie vorher: nur
 * fertige, öffentliche Medien stehen im Index). Bei jedem Fehler: tmp und verschobene Dateien weg, DB unverändert.
 */
export async function importArchive(
  input: AsyncIterable<Uint8Array>,
  o: ImportOpts,
): Promise<ImportReport> {
  const root = join(o.dataDir, "tmp", "import");
  await mkdir(root, { recursive: true });
  for (const d of await readdir(root).catch(() => [])) {
    const s = await stat(join(root, d)).catch(() => null);
    if (s && Date.now() - s.mtimeMs > STALE_MS)
      await rm(join(root, d), { recursive: true, force: true });
  }
  const tmp = join(root, randomUUID());
  await mkdir(tmp);
  const uploads = uploadDir({ DATA_DIR: o.dataDir });
  await mkdir(uploads, { recursive: true });
  const moved: string[] = [];
  try {
    let manifest: Manifest | undefined;
    let prepared!: ReturnType<typeof prepare>;
    const ids = new Map<string, string>(); // manifest publicId -> neue media.id
    for await (const item of readArchive(input, {
      maxFileBytes: o.maxFileBytes,
      maxTotalBytes: o.maxTotalBytes,
    })) {
      if (item.kind === "manifest") {
        manifest = item.manifest;
        prepared = prepare(manifest);
        const need = manifest.media.reduce((n, x) => n + x.file.size, 0);
        const fs = await statfs(tmp);
        if (fs.bavail * fs.bsize < need) throw new SpaceError("Zu wenig Speicherplatz");
        for (const x of manifest.media) ids.set(x.publicId, randomUUID());
      } else {
        await pipeline(
          Readable.from(item.body),
          createWriteStream(join(tmp, ids.get(item.media.publicId)!), { flags: "wx", mode: 0o600 }),
        );
      }
    }
    if (!manifest) throw new ArchiveError("manifest", "Manifest fehlt");

    for (const id of ids.values()) {
      await rename(join(tmp, id), join(uploads, id));
      moved.push(id);
    }

    const m = manifest;
    return o.db.transaction((tx) => {
      const now = new Date();
      let renamed = 0;
      const pick = (wanted: string, taken: (pid: string) => boolean) => {
        let pid = wanted;
        while (taken(pid)) pid = newPublicId();
        if (pid !== wanted) renamed++;
        return pid;
      };
      const newMedia = new Map<string, string>();
      m.media.forEach((x, i) => {
        const id = ids.get(x.publicId)!;
        const pid = pick(
          x.publicId,
          (p) => !!tx.select({ id: media.id }).from(media).where(eq(media.publicId, p)).get(),
        );
        newMedia.set(x.publicId, id);
        tx.insert(media)
          .values({
            id,
            ownerId: o.ownerId,
            publicId: pid,
            type: x.type,
            title: x.title,
            description: x.description,
            visibility: x.visibility,
            status: "processing",
            sizeBytes: x.file.size,
            season: x.season,
            episode: x.episode,
            explicit: x.explicit,
            createdAt: now,
            publishedAt: x.publishedAt ? new Date(x.publishedAt) : null,
            updatedAt: now,
          })
          .run();
        tx.insert(job)
          .values({
            id: randomUUID(),
            ownerId: o.ownerId,
            mediaId: id,
            kind: "process",
            runAfter: now,
            createdAt: now,
          })
          .run();
        const tags = prepared.tags[i]!;
        if (tags.length)
          tx.insert(mediaTag)
            .values(tags.map((tag) => ({ mediaId: id, ownerId: o.ownerId, tag })))
            .run();
      });
      for (const c of m.collections) {
        const id = randomUUID();
        tx.insert(collection)
          .values({
            id,
            ownerId: o.ownerId,
            publicId: pick(
              c.publicId,
              (p) =>
                !!tx
                  .select({ id: collection.id })
                  .from(collection)
                  .where(eq(collection.publicId, p))
                  .get(),
            ),
            title: c.title,
            description: c.description,
            visibility: c.visibility,
            createdAt: now,
            updatedAt: now,
          })
          .run();
        if (c.items.length)
          tx.insert(collectionItem)
            .values(
              c.items.map((pid, position) => ({
                collectionId: id,
                mediaId: newMedia.get(pid)!,
                ownerId: o.ownerId,
                position,
              })),
            )
            .run();
      }
      m.notes.forEach((n, i) => {
        // Wie bei Medien zählt kein fremdes Datum ungeprüft: 1970 bis jetzt (negative Zeitstempel bräche der Feed-Cursor).
        const at = new Date(Math.min(Math.max(Date.parse(n.createdAt), 0), now.getTime()));
        tx.insert(note)
          .values({
            id: randomUUID(),
            ownerId: o.ownerId,
            publicId: pick(
              n.publicId,
              (p) => !!tx.select({ id: note.id }).from(note).where(eq(note.publicId, p)).get(),
            ),
            body: prepared.notes[i]!,
            visibility: n.visibility,
            createdAt: at,
            updatedAt: now,
          })
          .run();
      });
      const s = o.applySettings ? m.settings : null;
      if (s) {
        const cover =
          s.coverPublicId && m.media.find((x) => x.publicId === s.coverPublicId)?.type === "image";
        const values = {
          title: s.title,
          description: s.description,
          language: s.language,
          author: s.author,
          category: CATEGORIES.find((c) => c === s.category) ?? null,
          explicit: s.explicit,
          coverMediaId: cover ? newMedia.get(s.coverPublicId!)! : null,
          embedPolicy: s.embedPolicy,
          theme: parseTheme(s.theme) ?? "standard",
          statsEnabled: s.statsEnabled ?? true,
          notesEnabled: s.notesEnabled ?? false,
          autoplay: s.autoplay ?? true,
          embedOrigins: JSON.stringify(prepared.origins),
          updatedAt: now,
        };
        tx.insert(instanceProfile)
          .values({ id: 1, ownerId: o.ownerId, ...values })
          .onConflictDoUpdate({ target: instanceProfile.id, set: values })
          .run();
      }
      return {
        media: m.media.length,
        skipped: m.skipped.length,
        collections: m.collections.length,
        notes: m.notes.length,
        settingsApplied: !!s,
        renamed,
      };
    });
  } catch (e) {
    await Promise.all(moved.map((id) => rm(join(uploads, id), { force: true })));
    throw e;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
