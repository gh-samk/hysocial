import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { buffer } from "node:stream/consumers";
import { and, asc, eq } from "drizzle-orm";
import {
  ArchiveError,
  manifestEntry,
  MAX_COVER_B64,
  MAX_POSTER_B64,
  PUBLIC_ID,
  README_NAME,
  writeArchive,
  type TarFile,
} from "@hysocial/archive";
import {
  collection,
  collectionItem,
  instanceProfile,
  media,
  mediaFile,
  mediaTag,
  note,
  type Db,
} from "@hysocial/db";
import type { Storage } from "@hysocial/storage";
import { loadSite } from "../share/profile.ts";

const README = `HySocial-Export / HySocial export

Deutsch: manifest.json beschreibt alle Medien, Kurzbeitraege, Sammlungen und Einstellungen. Unter media/<id>/ liegen die
Originale. Beitraege mit Passwortschutz sind als "private" exportiert (das Passwort wird nie exportiert).
Zugangsdaten, Sitzungen und Statistik sind nicht enthalten. Import: HySocial, Verwaltung, Daten.

English: manifest.json describes all media, short notes, collections and settings. The originals are in media/<id>/.
Posts protected by a password are exported as "private" (the password is never exported). Credentials,
sessions and statistics are not included. Import: HySocial, Admin, Data.
`;

const MAX_POSTER_TOTAL_B64 = 8 * 1024 * 1024;

const hashStream = async (stream: AsyncIterable<Uint8Array>) => {
  const h = createHash("sha256");
  for await (const c of stream) h.update(c);
  return h.digest("hex");
};

/** publicId des ersten fertigen Mediums, dessen Original fehlt (Zeile oder Datei), sonst null: erkennt Lücken vor dem Stream. */
export async function missingOriginal(db: Db, storage: Storage): Promise<string | null> {
  for (const m of db.select().from(media).where(eq(media.status, "ready")).all()) {
    const f = db
      .select()
      .from(mediaFile)
      .where(and(eq(mediaFile.mediaId, m.id), eq(mediaFile.variant, "original")))
      .get();
    if (!f || !(await storage.stat(f.storageKey))) return m.publicId;
  }
  return null;
}

/** publicId der ersten Notiz, die das Manifest-Schema ablehnen würde, sonst null (sonst bräche der Strom nach dem Header ab). Abgelehnt statt übersprungen, damit das Backup nie still Daten verliert. */
export const invalidNote = (db: Db): string | null =>
  db
    .select({ publicId: note.publicId })
    .from(note)
    .all()
    .find((n) => !PUBLIC_ID.test(n.publicId))?.publicId ?? null;

/**
 * Die Originale werden zweimal gelesen: erst hashen (das Manifest steht vorn im Archiv und braucht die SHA-256),
 * dann streamen. Der Hash-Durchlauf läuft im Strom, die Antwort beginnt also sofort.
 * shortcut: zweimal lesen statt gespeicherter Prüfsummen, bei sehr großen Instanzen Hash beim Upload speichern.
 */
async function* entries(db: Db, storage: Storage, appVersion: string): AsyncGenerator<TarFile> {
  const rows = db.select().from(media).orderBy(asc(media.createdAt)).all();
  const ready = rows.filter((m) => m.status === "ready");
  const skipped = rows
    .filter((m) => m.status === "processing" || m.status === "failed")
    .map((m) => ({ publicId: m.publicId, reason: m.status as "processing" | "failed" }));

  const exported = [];
  let posterB64Total = 0;
  for (const m of ready) {
    const f = db
      .select()
      .from(mediaFile)
      .where(eq(mediaFile.mediaId, m.id))
      .all()
      .find((x) => x.variant === "original");
    const got = f && (await storage.get(f.storageKey));
    if (!f || !got) throw new ArchiveError("truncated", `Original fehlt: ${m.publicId}`);
    const ext = f.storageKey.slice(f.storageKey.lastIndexOf(".") + 1);
    // Eigenes Titelbild als Base64 im Manifest; Gesamtgrenze, damit das Manifest unter seinem Limit bleibt.
    // shortcut: darüber hinaus fällt ein Titelbild beim Import auf "automatisch" zurück; bei Bedarf als Archivdatei ablegen.
    let poster: string | undefined;
    if (m.posterSource === "custom" && posterB64Total < MAX_POSTER_TOTAL_B64) {
      const pf = db
        .select()
        .from(mediaFile)
        .where(and(eq(mediaFile.mediaId, m.id), eq(mediaFile.variant, "poster")))
        .get();
      const pg = pf && (await storage.get(pf.storageKey));
      const b64 = pg && (await buffer(pg.stream)).toString("base64");
      if (b64 && b64.length <= MAX_POSTER_B64) {
        poster = b64;
        posterB64Total += b64.length;
      }
    }
    exported.push({
      m,
      poster,
      key: f.storageKey,
      mime: f.mime,
      size: got.size,
      path: `media/${m.publicId}/original.${ext}`,
      sha256: await hashStream(got.stream),
    });
  }

  const publicOf = new Map(ready.map((m) => [m.id, m.publicId]));
  const tags = db.select().from(mediaTag).orderBy(asc(mediaTag.tag)).all();
  const profile = db.select().from(instanceProfile).where(eq(instanceProfile.id, 1)).get();
  const site = loadSite(db);
  const collections = db.select().from(collection).orderBy(asc(collection.createdAt)).all();
  const notes = db.select().from(note).orderBy(asc(note.createdAt), asc(note.id)).all();
  const items = db
    .select()
    .from(collectionItem)
    .orderBy(asc(collectionItem.collectionId), asc(collectionItem.position))
    .all();

  const avatar = site.avatarKey ? await storage.get(site.avatarKey) : null;
  const avatarB64 = avatar && (await buffer(avatar.stream)).toString("base64");
  const cover = site.coverKey ? await storage.get(site.coverKey) : null;
  const coverRaw = cover && (await buffer(cover.stream)).toString("base64");
  const coverB64 = coverRaw && coverRaw.length <= MAX_COVER_B64 ? coverRaw : null; // älteres, größeres Cover: nicht ins Archiv, sonst scheitert der Import

  yield manifestEntry({
    format: "hysocial-archive",
    version: 1,
    exportedAt: new Date().toISOString(),
    appVersion,
    media: exported.map(({ m, poster, mime, size, path, sha256 }) => ({
      publicId: m.publicId,
      type: m.type,
      title: m.title,
      description: m.description,
      visibility: m.visibility === "password" ? "private" : m.visibility,
      publishedAt: m.publishedAt?.toISOString() ?? null,
      season: m.season,
      episode: m.episode,
      explicit: m.explicit,
      createdVia: m.createdVia,
      tags: tags.filter((t) => t.mediaId === m.id).map((t) => t.tag),
      ...(poster && { posterSource: "custom" as const, poster }),
      file: { path, size, sha256, mime },
    })),
    skipped,
    collections: collections.map((c) => ({
      publicId: c.publicId,
      title: c.title,
      description: c.description,
      visibility: c.visibility,
      items: items
        .filter((i) => i.collectionId === c.id)
        .flatMap((i) => publicOf.get(i.mediaId) ?? []),
    })),
    notes: notes.map((n) => ({
      publicId: n.publicId,
      body: n.body,
      visibility: n.visibility,
      createdVia: n.createdVia,
      createdAt: n.createdAt.toISOString(),
    })),
    settings: profile
      ? {
          title: site.title,
          description: site.description,
          language: site.language,
          author: site.author,
          category: site.category,
          explicit: site.explicit,
          coverPublicId: null,
          embedPolicy: site.embedPolicy,
          embedOrigins: site.embedOrigins,
          theme: site.theme,
          statsEnabled: site.statsEnabled,
          notesEnabled: site.notesEnabled,
          autoplay: site.autoplay,
          imagesEnabled: site.imagesEnabled,
          reelsEnabled: site.reelsEnabled,
          videosEnabled: site.videosEnabled,
          podcastsEnabled: site.podcastsEnabled,
          bio: site.bio,
          links: site.links,
          ...(avatarB64 && { avatar: avatarB64 }),
          ...(coverB64 && { cover: coverB64 }),
        }
      : null,
  });
  const readme = Buffer.from(README, "utf8");
  yield { name: README_NAME, size: readme.length, source: [readme] };

  for (const f of exported)
    yield {
      name: f.path,
      size: f.size,
      source: (async function* () {
        const got = await storage.get(f.key);
        if (!got) throw new ArchiveError("truncated", "Original fehlt");
        yield* got.stream;
      })(),
    };
}

/** Das ganze Archiv als Bytestrom; enthält nur Originale und Metadaten, nie Zugangsdaten oder Statistik. */
export const exportArchive = (db: Db, storage: Storage, appVersion: string) =>
  writeArchive(entries(db, storage, appVersion));
