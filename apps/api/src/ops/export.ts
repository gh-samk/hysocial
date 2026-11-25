import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { and, asc, eq } from "drizzle-orm";
import {
  ArchiveError,
  manifestEntry,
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
    exported.push({
      m,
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

  yield manifestEntry({
    format: "hysocial-archive",
    version: 1,
    exportedAt: new Date().toISOString(),
    appVersion,
    media: exported.map(({ m, mime, size, path, sha256 }) => ({
      publicId: m.publicId,
      type: m.type,
      title: m.title,
      description: m.description,
      visibility: m.visibility === "password" ? "private" : m.visibility,
      publishedAt: m.publishedAt?.toISOString() ?? null,
      season: m.season,
      episode: m.episode,
      explicit: m.explicit,
      tags: tags.filter((t) => t.mediaId === m.id).map((t) => t.tag),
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
          coverPublicId: (site.coverMediaId && publicOf.get(site.coverMediaId)) || null,
          embedPolicy: site.embedPolicy,
          embedOrigins: site.embedOrigins,
          theme: site.theme,
          statsEnabled: site.statsEnabled,
          notesEnabled: site.notesEnabled,
          autoplay: site.autoplay,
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
