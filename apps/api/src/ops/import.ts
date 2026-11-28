import { randomUUID } from "node:crypto";
import { Readable as NodeReadable } from "node:stream";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, rm, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { eq } from "drizzle-orm";
import { ArchiveError, readArchive, type Manifest } from "@hysocial/archive";
import { storageKey, type Storage } from "@hysocial/storage";
import {
  collection,
  collectionItem,
  instanceProfile,
  job,
  media,
  mediaFile,
  mediaTag,
  note,
  type Db,
} from "@hysocial/db";
import { publicId as newPublicId } from "../media/domain.ts";
import { normalizeNote } from "../notes-domain.ts";
import { posterRows, putPosterFiles, renderPoster } from "../media/poster.ts";
import { parseTheme } from "./domain.ts";
import { podcastCover, squareAvatar } from "../share/avatar.ts";
import { CATEGORIES, loadSite, normalizeBio, normalizeLinks } from "../share/profile.ts";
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
  /** Für das Profilbild aus dem Archiv; ohne Storage bleibt es unberücksichtigt. */
  storage?: Storage;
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
  const s = m.settings;
  const bio = s?.bio === undefined ? "" : normalizeBio(s.bio);
  const links = normalizeLinks(s?.links ?? []);
  if (bio === null || links === null) throw new ArchiveError("manifest", "Ungültiger Profilkopf");
  const types = [
    s?.imagesEnabled,
    s?.reelsEnabled,
    s?.videosEnabled,
    s?.podcastsEnabled,
    s?.notesEnabled ?? false,
  ];
  if (s && !types.some((x) => x ?? true))
    throw new ArchiveError("manifest", "Keine Inhaltsart eingeschaltet");
  return { bio, links, notes: notes as string[], tags: tags as string[][], origins: origins ?? [] };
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
  let avatarKey: string | undefined;
  let cover: { key: string; px: number } | undefined;
  const posterKeys: string[] = [];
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
    // Profilbild vor der Transaktion (Storage ist asynchron); unlesbare Bilddaten: kein Bild, der Import läuft weiter.
    const b64 = o.applySettings && o.storage ? m.settings?.avatar : undefined;
    const avatar = b64 ? await squareAvatar(Buffer.from(b64, "base64")) : null;
    if (avatar && o.storage) {
      avatarKey = storageKey(randomUUID(), "thumb", "webp");
      await o.storage.put(avatarKey, NodeReadable.from(avatar), avatar.length);
    }
    // Podcast-Cover wie das Profilbild; unlesbar oder nicht im Archiv: das vorhandene Cover bleibt.
    const coverB64 = o.applySettings && o.storage ? m.settings?.cover : undefined;
    const newCover = coverB64 ? await podcastCover(Buffer.from(coverB64, "base64")) : null;
    if (newCover && o.storage) {
      cover = { key: storageKey(randomUUID(), "feed", "jpg"), px: newCover.px };
      await o.storage.put(cover.key, NodeReadable.from(newCover.data), newCover.data.length);
    }
    // Eigene Titelbilder von Video und Reel: Dateien jetzt ablegen, Zeilen in der Transaktion. Unlesbares Bild: automatisch.
    const posters = new Map<string, ReturnType<typeof posterRows>>();
    if (o.storage)
      for (const x of m.media) {
        if (x.posterSource !== "custom" || !x.poster || (x.type !== "video" && x.type !== "reel"))
          continue;
        const r = await renderPoster(Buffer.from(x.poster, "base64"), x.type, false);
        if (typeof r === "string") continue;
        const rows = posterRows({ id: ids.get(x.publicId)!, ownerId: o.ownerId }, r, x.type);
        posterKeys.push(...rows.map((f) => f.storageKey));
        await putPosterFiles(o.storage, rows, r);
        posters.set(x.publicId, rows);
      }
    const before = loadSite(o.db);
    const oldAvatar = avatarKey ? before.avatarKey : null;
    const oldCover = cover ? before.coverKey : null;
    const report = o.db.transaction((tx) => {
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
            createdVia: x.createdVia ?? "user",
            posterSource: posters.has(x.publicId) ? "custom" : "auto",
            createdAt: now,
            publishedAt: x.publishedAt ? new Date(x.publishedAt) : null,
            updatedAt: now,
          })
          .run();
        const pr = posters.get(x.publicId);
        if (pr)
          tx.insert(mediaFile)
            .values([...pr])
            .run(); // der Worker lässt poster/thumb bei "custom" stehen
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
            createdVia: n.createdVia ?? "user",
            createdAt: at,
            updatedAt: now,
          })
          .run();
      });
      const s = o.applySettings ? m.settings : null;
      if (s) {
        const values = {
          title: s.title,
          description: s.description,
          language: s.language,
          author: s.author,
          category: CATEGORIES.find((c) => c === s.category) ?? null,
          explicit: s.explicit,
          ...(cover && { coverKey: cover.key, coverPx: cover.px }),
          embedPolicy: s.embedPolicy,
          theme: parseTheme(s.theme) ?? "standard",
          statsEnabled: s.statsEnabled ?? true,
          notesEnabled: s.notesEnabled ?? false,
          autoplay: s.autoplay ?? true,
          embedOrigins: JSON.stringify(prepared.origins),
          imagesEnabled: s.imagesEnabled ?? true,
          reelsEnabled: s.reelsEnabled ?? true,
          videosEnabled: s.videosEnabled ?? true,
          podcastsEnabled: s.podcastsEnabled ?? true,
          bio: prepared.bio,
          profileLinks: JSON.stringify(prepared.links),
          ...(avatarKey && { avatarKey }), // ohne Bild im Archiv bleibt ein vorhandenes Profilbild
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
    if (oldAvatar) await o.storage?.delete(oldAvatar).catch(() => undefined);
    if (oldCover) await o.storage?.delete(oldCover).catch(() => undefined);
    return report;
  } catch (e) {
    await Promise.all(moved.map((id) => rm(join(uploads, id), { force: true })));
    if (avatarKey) await o.storage?.delete(avatarKey).catch(() => undefined);
    if (cover) await o.storage?.delete(cover.key).catch(() => undefined);
    await Promise.all(posterKeys.map((k) => o.storage?.delete(k).catch(() => undefined)));
    throw e;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}
