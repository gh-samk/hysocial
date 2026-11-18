# M2 – Teilen/Abonnieren

Ziel: Beiträge lassen sich einbetten (oEmbed + iframe-Player), per RSS abonnieren (Instanz, Typ, Sammlung), als Podcast in Apps hören, in Sammlungen ordnen und über Suche/Tags finden. Nur öffentliche Beiträge erscheinen in Feeds, Suche und Sitemap. Nicht in M2: Statistik/Zähler, Export/Import, Themes (alles M3), gemischter Zeitstrahl, private Feeds mit Token.

## Ergebnis (Definition of Done)
- `/feed.xml`, `/feed/<typ>.xml`, `/feed/c-<id>.xml` sind wohlgeformtes RSS 2.0 mit allen Pflichtfeldern; Autodiscovery-Links im Head.
- `/feed/podcasts.xml` besteht den Podcast-Feed-Check (Pflichtfelder Apple/Podcasting 2.0, Enclosure mit Länge und MIME) und lässt sich in einer Podcast-App abonnieren.
- `GET /api/oembed` liefert gültiges oEmbed 1.0; `/embed/<id>` läuft in fremder Seite per iframe, ohne Cookies und Tracking; Einbettbarkeit per Instanz-Einstellung steuerbar; alle anderen Seiten sind nicht einbettbar.
- Sammlungen (n:m, Reihenfolge, Sichtbarkeit) in Verwaltung und öffentlich; Suche und Tags finden nur sichtbare Beiträge; Index bleibt bei Änderung/Löschen konsistent.
- Tests grün (Typecheck, Lint, Build), Rauchtest bestanden, Version `0.3.0` (kein Tag ohne Freigabe).

## Bestand (aus M0/M1, wird genutzt)
Hono-API mit `media/{routes,domain,files,signing}.ts` (`canView`, `publicId()`, `PUBLIC_ID`), `/api/public/media(/:publicId)`, `/api/files/:publicId/:variant`; `packages/db` (`media`, `media_file`, `job`, `rate_limit`), `rate-limit.ts`; Astro-Seiten `images|reels|videos|podcasts`, `p/[id]`, `sitemap.xml.ts`, `robots.txt.ts`; `lib/{seo,public,server,media}.ts` (`siteOrigin()` = `APP_URL`), `layouts/Base.astro`, `TypeNav.astro`, `MediaGrid.tsx`, `Player.tsx`; Worker mit Prozessoren; Tokens in `tokens.css`. Es gibt noch keine Instanz-Einstellungen und keine Frame-Schutz-Header (Clickjacking auf `/admin` ist offen und wird in Schritt 7 geschlossen).

## Entscheidungen (selbst getroffen)
| # | Entscheidung | Begründung |
|---|---|---|
| E1 | Alle Feeds sind **RSS 2.0** (kein Atom), Podcast-Feed ist derselbe Typ mit iTunes-/`podcast:`-Namespaces. | Podcast-Apps verlangen RSS 2.0; ein Format = ein Generator. |
| E2 | XML per eigener Funktion `xml.ts` (`esc`, `tag`, `el`): escaped `& < > " '`, entfernt in XML 1.0 verbotene Zeichen (Steuerzeichen, ungepaarte Surrogate), **kein CDATA** (kein `]]>`-Ausbruch möglich), Attribute immer escaped, Tag-Namen nur aus fester Liste. Texte in Feeds sind Klartext. Keine XML-Bibliothek. | ~40 Zeilen, vollständig testbar; Bibliothek wäre neue Abhängigkeit mit Angriffsfläche (XXE nicht relevant, wir parsen kein XML). |
| E3 | Feeds liegen auf der Web-Seite (`/feed.xml`, `/feed/<typ>.xml`, `/feed/c-<publicId>.xml`) als Astro-Endpunkte nach dem Muster `sitemap.xml.ts`; Daten über neue API `GET /api/public/feed-items`. Links, `atom:link rel=self`, Enclosure-URLs nur aus `APP_URL`. | Bestehendes Muster, Rechteprüfung bleibt an einer Stelle (API), kein Host-Header. |
| E4 | Feed-Inhalt: nur `public` + `ready`, höchstens die neuesten 50, Sortierung `published_at` absteigend (Sammlung: nach Position). Enclosure ist Variante `web` (Video/Reel/Podcast: MP4/m4a) bzw. `display` (Bild), nie `original`. `length` aus `media_file.size_bytes`, `type` aus `mime`. `unlisted`, `password`, `private` nie, auch nicht in Sammlungs-Feeds. Fehlt die Variante, wird der Eintrag ausgelassen. | Plan-Vorgabe "Original nur Besitzer"; unlisted-Link im öffentlichen Feed wäre ein Leck. |
| E5 | `guid` = Permalink `APP_URL/p/<publicId>` (`isPermaLink="true"`), `pubDate` RFC 822 aus `published_at` (Fallback `created_at`). Antwort mit `ETag` + `Cache-Control: public, max-age=300`, `304` bei `If-None-Match`. | Stabile IDs für Apps; geringe Last. |
| E6 | Podcast-Show-Daten in neuer Tabelle `instance_profile` (genau eine Zeile): Titel, Beschreibung, Sprache (`de|en`), Autor (optional), Kategorie (feste kurze Liste), `explicit`, Cover = ein **öffentliches Bild-Medium**. Folge/Staffel/`explicit` als Spalten an `media` (nur für Podcast sinnvoll). Titel/Beschreibung dienen auch als Seitenname für Feeds/oEmbed. | Kleinste Struktur; kein Einstellungs-Framework. |
| E7 | Apple verlangt JPEG/PNG-Cover (1400–3000 px). Worker erzeugt für Bilder und Podcast-Cover zusätzlich JPEG-Variante `feed` (max. 1500 px, EXIF entfernt). Enum `mediaVariants` + Whitelist in `keys.ts`/`files.ts` erweitern, keine Migration (Text-Spalte). Ohne `feed` wird `itunes:image` weggelassen (Warnung in der Verwaltung). | Ohne eigene Variante bräuchte es On-the-fly-Konvertierung im Request. Altdaten: Start ist leer, kein Backfill. |
| E8 | Podcasting 2.0 nur: `podcast:locked` (no), `podcast:guid` (UUIDv5 aus Feed-URL ohne Schema, Namespace laut Spezifikation, `node:crypto` SHA-1), `podcast:medium` (`podcast`). Kapitel/Transkripte später. | Pflicht-Mindeststand, kein Aufwand sonst. |
| E9 | Einbettung: `/embed/<publicId>` (Astro-Seite, nur nativer Player, Link "Auf <Instanz> ansehen", keine Cookies, kein `Set-Cookie`, kein Skript von Dritten) für `public` und `unlisted`, sonst `404`. `password`/`private`/nicht fertig: `404`. oEmbed `GET /api/oembed?url=&format=json&maxwidth&maxheight`: `url` muss Origin = `APP_URL` und Pfad `/p/<publicId>` haben, sonst `404`; `format=xml` → `501`; Typ `photo` (Bild) bzw. `video` (alle anderen, `html` = iframe), Maße begrenzt. Autodiscovery `<link rel="alternate" type="application/json+oembed">` auf `/p/<id>` nur für `public`/`unlisted`. | oEmbed 1.0 ohne Mehrwert-Felder; nur Rechte der Beitragsseite. |
| E10 | Einbettbarkeit per Instanz-Einstellung `embed_policy`: `any` (Standard), `list` (Liste erlaubter Ursprünge), `off` (oEmbed/Embed `404`). Umsetzung: Header `Content-Security-Policy: frame-ancestors …` nur auf `/embed/*`; Einträge werden als Ursprünge validiert (`https://host[:port]`, optional `*.`-Präfix; keine Leerzeichen, `;`, `,`, Zeilenumbrüche). **Alle anderen Seiten** bekommen `frame-ancestors 'none'` + `X-Frame-Options: DENY` per Astro-Middleware (`src/middleware.ts`). | Standardmechanismus des Browsers; Validierung verhindert Header-Injection; schließt nebenbei Clickjacking im Admin. |
| E11 | Sammlungen: Tabellen `collection` (`public_id`, Titel, Beschreibung, Sichtbarkeit `public|unlisted|private`) und `collection_item` (`position`, Unique `(collection_id, media_id)`). **Kein Passwort für Sammlungen** (Passwortstufe nur bei Medien). Sichtbare Einträge: Sammlung `public` zeigt nur `public`-Medien; `unlisted` zeigt `public` + `unlisted`; `password`/`private`-Medien nie öffentlich (Besitzer sieht alles in der Verwaltung). Nur `public`-Sammlungen in Listen, Feeds, Sitemap; `unlisted` mit `noindex`. | Passwort-Mechanik (Cookie, Signaturen) wäre ein zweites Mal Code ohne Bedarf; Regel als reine Funktion testbar. |
| E12 | Reihenfolge: `PUT /api/collections/:id/items` ersetzt die geordnete Liste (Transaktion), Positionen 0..n-1. Oberfläche mit Hoch/Runter-Schaltflächen (kein Nur-Drag). | Eine Route, tastaturbedienbar. |
| E13 | Tags: Tabelle `media_tag(media_id, tag)` (Unique), Tag normalisiert (NFC, klein, Leerraum → `-`, 1–40 Zeichen, nur Buchstaben/Ziffern/`-`), höchstens 10 je Beitrag. Seite `/tag/<tag>`. | Keine eigene Tag-Entität nötig. |
| E14 | Suche über SQLite **FTS5**: Tabelle `search_idx` (`media_id UNINDEXED`, `title`, `description`, `tags`, Tokenizer `unicode61 remove_diacritics 2`). Eigener Index-Satz **nur für `public` + `ready`**. Pflege per Funktion `reindexMedia(db, id)` in `packages/db/src/search.ts`, die im selben Schritt/in derselben Transaktion wie jede Änderung aufgerufen wird (PATCH, Tags, Löschen, Worker setzt `ready`, Retry); sie löscht die Zeile immer zuerst und fügt nur ein, wenn sichtbar. Dazu `rebuildSearchIndex(db)` beim Start nur wenn Zeilenzahl nicht zur Zählung passt. Medien-only (Sammlungen nicht in der Suche). | Trigger können Tags nicht aggregieren und sind schwer zu testen; eine Funktion an einer Stelle, Konsistenz per Test belegt. |
| E15 | Suchanfrage: Eingabe (max. 100 Zeichen) wird in höchstens 5 Wörter zerlegt, jedes Wort in Anführungszeichen gesetzt (`"` entfernt) mit Präfix-`*`, nie roh in `MATCH`; Treffer per `JOIN media` erneut mit `visibility='public' AND status='ready'` gefiltert (Gürtel und Hosenträger). Rate-Limit pro IP (30/min, bestehendes `rate-limit.ts`); Ergebnisse paginiert über Cursor. Seite `/search?q=` ist GET-Formular (ohne JS nutzbar), Ausgabe wie überall escaped, `noindex`. | FTS-Syntax-Injection und Fehler (500 bei `"`/`*`/`NEAR`) ausgeschlossen. |
| E16 | Keine neuen Abhängigkeiten. FTS5 und SHA-1 sind in `better-sqlite3`/Node enthalten (Schritt 1 prüft FTS5 im Test, sonst Stopp). | ponytail. |
| E17 | Eine `unlisted`-Sammlung hat **keinen Feed** (`/feed/c-<publicId>.xml` → 404): Feeds sind öffentlich auffindbar, ein unlisted-Link soll es nicht sein. Gewollt, kein Fehler. | Rauchtest H4. |

## Datenmodell (Drizzle-Migration `0002`, jede Tabelle mit `owner_id`)
- `media` (+Spalten): `season` (int, null), `episode` (int, null), `explicit` (bool, Standard 0).
- `instance_profile`: `id` (=1), `owner_id`, `title`, `description`, `language`, `author`, `category`, `explicit`, `cover_media_id` (→ `media`, set null), `embed_policy` (`any|list|off`), `embed_origins` (JSON-Text, Liste), `updated_at`.
- `collection`: `id`, `owner_id`, `public_id` (unique), `title`, `description`, `visibility`, `created_at`, `updated_at`.
- `collection_item`: `collection_id` (cascade), `media_id` (cascade), `owner_id`, `position`; PK `(collection_id, media_id)`, Index `(collection_id, position)`.
- `media_tag`: `media_id` (cascade), `owner_id`, `tag`; PK `(media_id, tag)`, Index `(tag)`.
- `search_idx`: FTS5-Virtualtabelle per Hand-SQL in der Migration (`drizzle-kit generate --custom`), erste Befüllung per `rebuildSearchIndex`.

## Schritte

Reihenfolge: 1 → 2, 3, 4 (parallel nach 1) → 5 (nach 3+4) → 6 (nach 5) → 7 (nach 4); 8 (Design) parallel ab Start; 9 nach 2, 3, 4, 8; 10 nach 2, 3, 5, 7, 8; 11 zuletzt. Jeder Schritt endet mit grünem `pnpm test`, `typecheck`, `lint`. Tests: Vitest, reine Logik zuerst, dann `openDb(":memory:")` + `createApp(...).request(...)`.

### 1. Migration + reine Domänenlogik
- Ziel: Tabellen und testbare Regeln, noch keine Routen.
- Dateien: `packages/db/src/schema.ts`, Migration `0002` (inkl. FTS5-SQL), `apps/api/src/media/domain.ts` oder neu `apps/api/src/share/domain.ts`: `normalizeTag`, `normalizeTags`, `buildMatchQuery`, `collectionShows(collectionVisibility, mediaVisibility)`, `parseEmbedOrigins`, `frameAncestors(policy, origins)`.
- DB: siehe Datenmodell.
- Tests: Migration auf leerer und M1-DB; FTS5 verfügbar (`INSERT`/`MATCH`-Smoke); `normalizeTag` (Unicode, Länge, Sonderzeichen, Duplikate, Limit 10); `buildMatchQuery` (Anführungszeichen, `*`, `NEAR`, `OR`, leer, zu lang, nur Sonderzeichen → leere Anfrage = keine Treffer); `collectionShows`-Matrix; `parseEmbedOrigins` lehnt `;`, Leerzeichen, `\r\n`, `javascript:`, `*` allein, Pfade ab; `frameAncestors('off')` = `'none'`.
- Abnahme: Migration idempotent, Matrizen grün.
- Abhängig von: M1. Oberfläche: nein.

### 2. Suchindex-Pflege + Such- und Tag-API
- Ziel: konsistenter Index, Tags pflegen, öffentliche Suche.
- Dateien: `packages/db/src/search.ts` (`reindexMedia`, `rebuildSearchIndex`), Aufrufe in `apps/api/src/media/routes.ts` (PATCH inkl. Sichtbarkeit/Tags, DELETE, Retry), Worker `run.ts` (nach `ready`), `apps/api/src/media/search.ts` (Routen), Start in `index.ts` (Zählabgleich).
- API: `PATCH /api/media/:id` nimmt `tags: string[]` (Admin); `GET /api/public/search?q&cursor` (Rate-Limit, nur `public`+`ready`); `GET /api/public/tags/:tag?cursor`.
- Tests: Konsistenz je Übergang: `private→public` (findbar), `public→unlisted|password|private` (sofort nicht mehr), Titel/Tag geändert (neue Begriffe ja, alte nein), Löschen (weg), `failed`/`processing` (nie); bösartige Suche (`"`, `*`, `)`, `NEAR(`, 10 000 Zeichen) → `200` mit leerer/sinnvoller Liste, nie `500`; Rate-Limit `429`; Anführungszeichen/HTML im Titel erscheint nur als Text in JSON; Rebuild stellt zerstörten Index wieder her; Besitzer-Suche findet nichts Zusätzliches (gleiche öffentliche Sicht).
- Abnahme: Tests aus Rauchtest "Suche" automatisiert.
- Abhängig von: 1. Oberfläche: nein.

### 3. Sammlungen: API
- Ziel: Anlegen, Bearbeiten, Reihenfolge, Zuordnung; öffentliche Sicht.
- Dateien: `apps/api/src/collections.ts`, Einbindung in `app.ts`.
- API: Admin `GET/POST /api/collections`, `GET/PATCH/DELETE /api/collections/:id`, `PUT /api/collections/:id/items` (geordnete Medien-IDs, nur eigene, keine Duplikate, Limit 500). Öffentlich `GET /api/public/collections` (nur `public`), `GET /api/public/collections/:publicId` (`public`/`unlisted`, Einträge nach `collectionShows`, nur `ready`, in Reihenfolge, paginiert); sonst `404`.
- Tests: Admin ohne Session `401`; öffentliche Antwort enthält nie `private`/`password`-Medien oder unfertige; `private`-Sammlung fremd `404`; `unlisted` nicht in der Liste; Medium löschen entfernt Zuordnung, Reihenfolge bleibt lückenlos; n:m (ein Medium in zwei Sammlungen); Reihenfolge-Ersatz atomar (fremde/doppelte ID → `400`, nichts geändert); Sichtbarkeitswechsel eines Mediums wirkt sofort auf Sammlung.
- Abnahme: Rauchtest "Sammlung mit Reihenfolge" per API reproduzierbar.
- Abhängig von: 1. Oberfläche: nein.

### 4. Instanzprofil, Embed-Richtlinie, Podcast-Felder
- Ziel: Einstellungen für Show und Einbettung, Episodendaten am Medium.
- Dateien: `apps/api/src/share/profile.ts`, `media/routes.ts` (PATCH: `season`, `episode`, `explicit`; Wertebereiche), `packages/config` unverändert.
- API: Admin `GET/PUT /api/settings/site`; öffentlich `GET /api/public/site` (nur Titel, Beschreibung, Sprache, Autor, Kategorie, `explicit`, Cover-URL falls das Cover-Medium `public`+`ready`, `embedPolicy`, bereinigte `embedOrigins`; keine Besitzer-E-Mail). Standardwerte: Titel aus Besitzername, `embed_policy=any`.
- Tests: Cover nur aus eigenem Bild-Medium; ungültige Ursprünge → `400` (siehe Schritt 1); `public/site` ohne Session lesbar, enthält nie private Felder; Staffel/Folge nur ganze Zahlen 1–9999; Cover wird `private` → öffentliche Antwort ohne Cover.
- Abnahme: Einstellungen persistent, Defaults vorhanden.
- Abhängig von: 1. Oberfläche: nein.

### 5. XML-Baustein + RSS (Instanz, Typ, Sammlung)
- Ziel: wohlgeformte Feeds mit Autodiscovery-Daten.
- Dateien: `apps/web/src/lib/xml.ts`, `lib/feed.ts` (reine Funktion `rssXml(channel, items)`), `pages/feed.xml.ts`, `pages/feed/[slug].xml.ts` (`images|reels|videos|podcasts|c-<publicId>`), API `GET /api/public/feed-items?type&collection&limit` (liefert pro Beitrag Titel, Beschreibung, `publicId`, `publishedAt`, `durationMs`, Variante, MIME, Größe, Episodendaten; nur `public`+`ready`), `lib/server.ts` (Abruf), `layouts/Base.astro` (Head-Slot für `<link rel="alternate" type="application/rss+xml">`, Standard: Instanz-Feed).
- Tests: `esc`/`el` mit `<`, `&`, `"`, `'`, `]]>`, Steuerzeichen (`\u0000`, `\u0008`), Surrogate, Emoji, 100-kB-Text; Feed-Test parst die Ausgabe mit dem in Node verfügbaren `DOMParser`-freien Weg (Test nutzt `xmllint --noout`, `describe.skipIf` ohne `xmllint`, plus Struktur-Assertions); Pflichtfelder `channel` (`title`, `link`, `description`), je `item` (`title` oder `description`, `guid`, `pubDate`, `enclosure` mit `url`, `length`, `type`); Host-Header manipuliert → alle URLs aus `APP_URL`; Sammlung `unlisted`/`private`, Typ ohne Treffer → leerer gültiger Feed bzw. `404` für unbekannte Sammlung; kein `original`-Link, kein `unlisted`-Beitrag; `304` bei `If-None-Match`.
- Abnahme: `xmllint` ok, Rauchtest "Feed-Validierung" lokal.
- Abhängig von: 3, 4. Oberfläche: nein (nur Head).

### 6. Podcast-RSS + JPEG-Cover im Worker
- Ziel: Feed `/feed/podcasts.xml` für Podcast-Apps.
- Dateien: `lib/feed.ts` (Podcast-Zweig), `lib/uuid5.ts` (klein, `podcast:guid`), Worker `process/image.ts` und `process/audio.ts` (Variante `feed`), `media/domain` + `packages/storage/keys.ts` (Whitelist `feed`), `files.ts` (Variante freigeben, gleiche Rechte wie `display`/`cover`).
- Inhalt: Channel `title`, `link` (`APP_URL/podcasts`), `description`, `language`, `itunes:author`, `itunes:explicit`, `itunes:category`, `itunes:image href` (Variante `feed` des Cover-Mediums), `itunes:type episodic`, `podcast:locked`, `podcast:guid`, `podcast:medium`, `atom:link rel=self`. Item: `title`, `description`, `enclosure` (m4a), `guid`, `pubDate`, `itunes:duration` (Sekunden), `itunes:episode`/`season` (nur wenn gesetzt), `itunes:episodeType full`, `itunes:explicit`, `itunes:image` (Variante `feed` des Beitrags, sonst weglassen).
- Tests: Feed-Struktur gegen Pflichtliste; `podcast:guid` bekannter Testvektor (UUIDv5 von `podnews.net/rss`); `length` = Dateigröße der Variante `web`; Reihenfolge, Escape bei Titeln mit `&`/`<`; leere Show (kein Cover/keine Folge) liefert gültigen Feed ohne leere Tags; Worker-Test: Bild/Podcast-Cover ergibt JPEG ≤ 1500 px ohne EXIF.
- Abnahme: Rauchtest "Podcast-Feed".
- Abhängig von: 5. Oberfläche: nein.

### 7. oEmbed + Embed-Seite + Frame-Header
- Ziel: Einbetten in fremden Seiten, alles andere gegen Einbetten geschützt.
- Dateien: `apps/api/src/share/oembed.ts`, `apps/web/src/pages/embed/[id].astro` (eigene schlanke Seite ohne `Base`-Kopfzeile, nur Player + Link zum Original), `src/middleware.ts` (Header), `pages/p/[id].astro` (Autodiscovery + später Kopier-Schaltfläche), `lib/seo.ts`.
- Inhalt: Header nach E10 (Embed: `frame-ancestors` je Richtlinie, kein `X-Frame-Options`, `Referrer-Policy: no-referrer`; sonst `DENY` + `frame-ancestors 'none'`); Embed-Seite setzt kein Cookie; `/embed` bei `off` und für `password`/`private`/nicht fertig `404`; Player ohne `autoplay`/`loop`.
- Tests: oEmbed-Matrix (`public`/`unlisted` ok; `password`, `private`, `processing`, unbekannt, fremder Origin, `../`, `javascript:`-URL → `404`); Felder (`version`, `type`, `title`, `provider_name`, `provider_url`, `html`, `width`, `height`, `thumbnail_url`) und `maxwidth/maxheight` begrenzen; `html` enthält nur escaped Attributwerte (bösartiger Titel); Header-Test pro Richtlinie (`any`, `list` mit zwei Ursprüngen, `off`); alle anderen Pfade tragen `DENY`; `Set-Cookie` fehlt auf `/embed`.
- Abnahme: Rauchtest "Embed in fremder Seite" (Browser, Testseite von anderem Ursprung).
- Abhängig von: 4. Oberfläche: Embed-Seite ja (schlank, nach Design-Spezifikation 8).

### 8. Design-Spezifikation M2 (Designer, Skill `ui-ux-pro-max`)
- Ziel: `docs/design/m2-spec.md` + Ergänzung `copy.de/en.json`, nur Tokens aus `tokens.css`, keine Magic Numbers; Abweichungen begründet; Basis `design-spec.md` und `m1-spec.md` (Raster, Navigation, `.btn`, `.notice`, `.chip`, `.dialog`).
- Inhalt: Admin Sammlungen (Liste, Formular, Medienauswahl, Hoch/Runter-Reihenfolge mit Statusansage `aria-live`, Sichtbarkeitserklärung ohne Passwort), Admin "Teilen" (Show-Daten, Cover-Auswahl, Embed-Richtlinie mit Ursprungsliste und Fehlertexten, Feed-URLs mit Kopieren-Schaltfläche, Warnung bei fehlendem Cover/`feed`-Variante), Medium-Formular (Tags als Eingabe mit Chips, Folge/Staffel/Explicit nur bei Podcast), öffentlich: Sammlungsliste und -seite (Raster wie M1, Reihenfolgenummer sichtbar nur dort), Tag-Seite, Suchseite (Formular, Treffer als Raster, Leerzustand, Fehler, Rate-Limit-Meldung), Kopf-Navigation (Sammlungen, Suche), Teilen-Dialog auf Beitragsseite (Link kopieren, Embed-Code, Feed), Embed-Seite (Player ruhig, 16:9/9:16/Audio, Link), Feed-Hinweis ("RSS abonnieren"). Hell/Dunkel, Tastatur, Fokus, Mobil/Tablet/Desktop, Leer-/Lade-/Fehlerzustände.
- Abnahme: jede Ansicht aus 9, 10 und 7 (Embed) abgedeckt.
- Abhängig von: nichts (parallel ab Start). Oberfläche: ja.

### 9. Verwaltungs-Oberfläche
- Ziel: Sammlungen, Teilen-Einstellungen, Tags/Folge/Staffel im Medium-Formular.
- Dateien: `apps/web/src/pages/admin/{collections,share}/…astro` bzw. Erweiterung `admin/[section].astro`, `components/{CollectionList,CollectionForm,ShareSettings,TagInput}.tsx`, `MediaEditForm.tsx` (Tags, Folge, Staffel, Explicit), `lib/collections.ts` (reine Logik: Verschieben, Eingabevalidierung), i18n de/en.
- Tests: Logik in `lib/` (Hoch/Runter an Rändern, Duplikate, Tag-Normalisierung wie API, Ursprungs-Eingabe-Prüfung wie API); `hardcoded.test.ts` bleibt grün.
- Abnahme: Sammlung anlegen, Medien zuordnen, Reihenfolge ändern, Show-Daten speichern, Embed-Richtlinie wechseln.
- Abhängig von: 2, 3, 4, 8. Oberfläche: ja (Spec aus 8).

### 10. Öffentliche Seiten: Sammlungen, Tags, Suche, Teilen
- Ziel: öffentliche Sicht, Navigation, Autodiscovery überall.
- Dateien: `pages/c/index.astro`, `pages/c/[id].astro`, `pages/tag/[tag].astro`, `pages/search.astro`, `TypeNav.astro`/Kopf (Links Sammlungen, Suche), `p/[id].astro` (Tags als Links, Teilen-Dialog), `TypePage.astro` (Feed-Link im Head je Typ), `sitemap.xml.ts` (öffentliche Sammlungen), `lib/seo.ts` (Sammlung: OG, `noindex` bei `unlisted`; Suche `noindex`), `robots.txt.ts` (`/search`, `/embed/` disallow).
- Tests: Logik (Suche-URL, Tag-Link-Bau, Autodiscovery pro Seite); SEO-Matrix Sammlung; Suchformular escaped `q` im Ergebnistext und Attributen (`"><script>`); Sitemap enthält nur `public`-Sammlungen; keine Seite setzt `autoplay`.
- Abnahme: Rauchtest Punkte "Suche", "Sammlung", Autodiscovery im Quelltext.
- Abhängig von: 2, 3, 5, 7, 8. Oberfläche: ja.

### 11. Compose, Caddy, Doku, Abschluss
- Ziel: M2 lauffähig dokumentiert.
- Dateien: `Caddyfile` (Feed-Pfade an Astro, keine Header-Überschreibung für `/embed`, `X-Content-Type-Options`), README (Feed-URLs, Podcast-App, Einbetten, Richtlinie), `docs/STATUS.md`, Version `0.3.0`.
- Tests: `docker compose up`, Rauchtest vollständig.
- Abhängig von: alle. Oberfläche: nein.

## Rauchtest (Prüfer mit Browser/`curl`, Instanz mit M1-Stand und einigen Testdaten)
Testdaten: je ein `public`-, `unlisted`-, `password`-, `private`-Beitrag pro Typ (Titel jeweils eindeutig, z. B. "Alpha-Öffentlich", "Alpha-Link", "Alpha-Passwort", "Alpha-Privat"), ein Podcast mit Folge 3/Staffel 1, Titel mit `& < > "` und Emoji.
1. **Feed wohlgeformt**: `/feed.xml`, `/feed/images.xml`, `/feed/reels.xml`, `/feed/videos.xml`, `/feed/c-<id>.xml` mit `xmllint --noout` und im W3C Feed Validator (bei öffentlicher Instanz) prüfen; Pflichtfelder vorhanden; nur `public`-Beiträge; Sonderzeichen korrekt escaped; Enclosure-URL ruft `web` auf und `length` stimmt (`curl -I`); `original` kommt nirgends vor; Anfrage mit gefälschtem `Host` ändert keine URL; zweiter Aufruf mit `If-None-Match` → `304`.
2. **Podcast-Feed**: `/feed/podcasts.xml` in Standard-Validator-Regeln (Apple Podcasts Connect/Podbase: Cover JPEG ≥ 1400 px, `itunes:*`, `enclosure`, `guid`, `pubDate`, `language`, `explicit`), `podcast:guid` stabil, Folge/Staffel erscheinen; in einer Podcast-App abonnieren, Folge abspielen und vorspulen (Range). `unlisted`/`password`/`private`-Folge fehlt.
3. **oEmbed**: `GET /api/oembed?url=<APP_URL>/p/<id>&format=json` für `public` und `unlisted` ok (gültiges JSON, `html` = iframe); für `password`, `private`, unbekannte ID, fremde Domain, `format=xml` → `404`/`501`; Autodiscovery-Link im Quelltext von `/p/<id>`.
4. **Embed in fremder Seite**: lokale Testseite von anderem Ursprung mit `<iframe src="…/embed/<id>">`: bei Richtlinie `any` sichtbar und per Klick abspielbar, kein Autoplay, keine Cookies/Drittanfragen (Netzwerk-Tab); `list` ohne diesen Ursprung blockiert (Konsole: frame-ancestors), mit Ursprung geht; `off` → `404`. `/p/<id>`, `/admin` und `/login` in iframe: blockiert. `password`/`private` unter `/embed/` → `404`.
5. **Suche**: "Alpha" findet nur den Öffentlich-Beitrag; Sichtbarkeit auf `private` → sofort nicht mehr; zurück auf `public` → wieder; Beitrag löschen → weg; Titel ändern → neuer Begriff ja, alter nein; Tag-Seite `/tag/<tag>` nur sichtbare. Eingaben `"`, `*`, `NEAR(a b)`, `<script>`, 10 000 Zeichen → keine Fehlerseite, Ausgabe escaped; 31. Anfrage in einer Minute → Hinweis "zu viele Anfragen".
6. **Sammlung mit Reihenfolge**: Sammlung anlegen, 4 Beiträge verschiedener Typen (davon einer `private`) zuordnen, Reihenfolge ändern; öffentliche Seite zeigt Reihenfolge ohne den `private`-Beitrag; Feed der Sammlung folgt Reihenfolge; Sichtbarkeit `private` → Seite `404`, Feed `404`; `unlisted` → Seite per Link, nicht in `/c`, `noindex`; Beitrag in zwei Sammlungen.
7. **Autodiscovery/Sitemap**: Head enthält `application/rss+xml` je Seite (Start, Typ, Sammlung); `sitemap.xml` enthält `public`-Sammlungen, keine Tag/Such/Embed-Seiten; `robots.txt` sperrt `/search` und `/embed/`.
8. **Löschen/Aufräumen**: Beitrag löschen → Suche, Sammlung, Feed ohne Eintrag; Cover-Medium privat stellen → Podcast-Feed ohne `itunes:image` und Warnung in der Verwaltung.

## Prüffokus Sicherheit (für `team-sicherheitspruefer` am Ende)
XML-Injection (Titel/Beschreibung/Tags/Show-Daten, `]]>`, Steuerzeichen, Attribute), FTS-Query-Injection, Konsistenz Suchindex bei Sichtbarkeitswechsel, oEmbed-`url` (SSRF/Host-Verwechslung: es wird nie abgerufen, nur geparst), Header-Injection über `embed_origins`, Frame-Schutz auf allen Seiten, Feeds ohne `unlisted`/`password`/`private`, Original nie in Feeds, Host-Header, Rate-Limit Suche.

## Annahmen
- Annahme: RSS 2.0 für alle Feeds, kein Atom.
- Annahme: Private/Passwort/unlisted-Feeds gibt es in M2 nicht; Feeds sind ohne Cookies und ohne Token nutzbar.
- Annahme: Einbetten ist standardmäßig für alle Ursprünge erlaubt (`any`), per Einstellung begrenzbar oder ganz aus.
- Annahme: Autor und Kategorie sind optional; keine E-Mail im Feed (`itunes:owner` wird weggelassen).
- Annahme: Sammlungen haben kein Passwort; Suche gilt nur Beiträgen, nicht Sammlungen.
- Annahme: Kein Backfill der JPEG-Variante `feed` (Instanz startet leer).

## Offene Fragen an Samuel (nicht blockierend, Annahme gilt sonst)
1. Sollen später auch nicht-öffentliche Podcasts (nur per Token-URL, z. B. `/feed/t/<128-Bit-Token>.xml`, widerrufbar, ohne Cookies) möglich sein? Annahme: nein in M2, nur öffentliche Feeds; Token-Feeds wären ein eigener kleiner Schritt (Token-Tabelle, Rotation) nach v1.0.
2. Einbetten standardmäßig überall erlaubt oder zuerst aus? Annahme: überall erlaubt (`any`), in der Verwaltung umstellbar.
3. Welche Angaben dürfen öffentlich im Podcast-Feed stehen (Autorname, Kategorie, Kontakt-E-Mail)? Annahme: Autor und Kategorie nur, wenn du sie einträgst, keine E-Mail.

## Risiken
- **FTS-Index driftet** (Änderung ohne `reindexMedia`): ein Aufrufpunkt je Mutation, Konsistenztest über alle Übergänge, `rebuildSearchIndex` beim Start bei abweichender Zählung. Neue Schreibpfade (z. B. M3-Import) müssen die Funktion nutzen.
- **Drizzle und virtuelle Tabelle**: `drizzle-kit` kennt FTS5 nicht; Migration ist Hand-SQL, künftige `generate`-Läufe dürfen die Tabelle nicht löschen (im Review der Migration prüfen).
- **Podcast-Verzeichnisse streng**: Cover-Format/-Größe, Enclosure-Länge (muss exakt der Dateigröße entsprechen), Range-Unterstützung der Datei-Route; mit echtem Validator und App prüfen. Ändert sich das `web`-File, ändert sich `length` (ETag aus Feed-Inhalt).
- **Feed-Last**: kurzes Caching (300 s) und Limit 50 Einträge; kein Rate-Limit, da öffentlich und billig. Bei Bedarf Caddy-Cache.
- **Embed-Missbrauch (Hotlinking)**: Einbetten verbraucht Bandbreite; Richtlinie `list`/`off` als Schalter, Hinweis im README.
- **Frame-Header global**: falsch gesetzter Header kann Admin/Login unbrauchbar machen (Browser zeigt nichts); Test über alle Seiten, `/embed` ist die einzige Ausnahme.
- **Altlast Original/EXIF**: `feed`-Variante kommt aus der bereinigten Pipeline, nie aus dem Original-Pfad.
- **FTS5 fehlt im Build**: Schritt 1 bricht dann ab; Rückfall `LIKE`-Suche (langsam, nur für kleine Instanzen), Entscheidung dann mit Samuel.
