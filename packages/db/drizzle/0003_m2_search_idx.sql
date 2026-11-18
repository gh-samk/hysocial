-- Von Hand: drizzle-kit kennt FTS5-Virtualtabellen nicht. Sie stehen weder in schema.ts noch im Snapshot,
-- daher löscht ein späterer `drizzle-kit generate` sie nicht (geprüft: "nothing to migrate").
-- Pflege nur über reindexMedia/rebuildSearchIndex (src/search.ts); Befüllung beim API-Start.
CREATE VIRTUAL TABLE `search_idx` USING fts5(
	media_id UNINDEXED,
	title,
	description,
	tags,
	tokenize = 'unicode61 remove_diacritics 2'
);
