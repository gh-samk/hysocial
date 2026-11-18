import { sql } from "drizzle-orm";
import type { Db } from "./index.ts";

type Writer = Pick<Db, "run" | "get">;

// Der Index enthält nur öffentlich sichtbare Medien (public + ready); Tags stehen als Wörter in einer Spalte.
const INSERT_VISIBLE = sql`insert into search_idx (media_id, title, description, tags)
  select m.id, m.title, m.description,
    coalesce((select group_concat(t.tag, ' ') from media_tag t where t.media_id = m.id), '')
  from media m where m.visibility = 'public' and m.status = 'ready'`;

/**
 * Einzige Schreibstelle des Index: löscht die Zeile immer, fügt nur ein, wenn das Medium sichtbar ist.
 * Nach jeder Änderung an Titel, Beschreibung, Tags, Sichtbarkeit, Status oder Löschen aufrufen, möglichst
 * in derselben Transaktion. Auch nach dem Löschen aufrufbar (dann bleibt nur das Löschen).
 * shortcut: Löschen per media_id ist ein Tabellenscan, bei sehr großen Instanzen auf rowid umstellen.
 */
export function reindexMedia(db: Writer, mediaId: string): void {
  db.run(sql`delete from search_idx where media_id = ${mediaId}`);
  db.run(sql`${INSERT_VISIBLE} and m.id = ${mediaId}`);
}

export function rebuildSearchIndex(db: Writer): void {
  db.run(sql`delete from search_idx`);
  db.run(INSERT_VISIBLE);
}

/** Beim Start: baut neu auf, wenn die Zeilenzahl nicht zur Zahl sichtbarer Medien passt. */
export function ensureSearchIndex(db: Writer): boolean {
  const n = (q: ReturnType<typeof sql>) => db.get<{ n: number }>(q).n;
  const visible = n(
    sql`select count(*) n from media where visibility = 'public' and status = 'ready'`,
  );
  if (n(sql`select count(*) n from search_idx`) === visible) return false;
  rebuildSearchIndex(db);
  return true;
}
