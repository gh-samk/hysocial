# M3 – Betrieb

Ziel: Eine Instanz lässt sich sicher betreiben, sichern, umziehen und aktualisieren: offenes Export-/Import-Archiv, automatische Backups, anonyme Zähler, Kennzahlen für saas-instant, Themes, Einstellungsseite, eigene 404-Seite, wiederholbare Barrierefreiheitsprüfung, DE/EN-Doku, Installer und Release-Vorbereitung für v1.0.0. Nicht in M3: Föderation, Mehrbenutzer, API-Token-Upload, Weblate-Einrichtung, Token-Feeds, HLS.

## Ergebnis (Definition of Done)
- Export liefert ein offenes TAR-Archiv (Originale, Metadaten, Sammlungen, Tags, Einstellungen, **keine Geheimnisse**), nur mit Admin-Session + Re-Auth; Import auf einer zweiten Instanz stellt alles wieder her (Suchindex neu, Varianten vom Worker neu erzeugt).
- Täglicher SQLite-Backup-Lauf mit Rotation; Wiederherstellung und separates Medien-Backup dokumentiert und einmal real durchgespielt.
- Anonyme Zähler pro Medium und Tag in der Verwaltung sichtbar; Statistik-Tabelle enthält nachweislich keine IP, kein UA, keinen Hash; in `rate_limit` stehen nur gehashte Schlüssel (HMAC-SHA256, keine Klartext-IP oder -E-Mail); Embed zählt nicht.
- `/api/metrics` liefert echte Werte für `aktivePersonen`, `letzterEintragAm`, `appVersion` (= Release-Version), Vertrag mit saas-instant unverändert.
- Einstellungsseite (Passkey hinzufügen, Passwort ändern, Wiederherstellungscodes neu, Instanzname, Sprache, Theme, Statistik an/aus) und eigene 404-Seite; H4-Lücke `reauth` geschlossen.
- Drei feste Themes über Tokens, jeweils Hell/Dunkel mit geprüftem Kontrast.
- `pnpm a11y` (axe + Tastaturdurchlauf) läuft wiederholbar gegen eine Instanz und meldet keine schweren Verstöße.
- README, `docs/` (DE/EN), CONTRIBUTING, SECURITY aktuell; `install.sh` idempotent getestet; Release-Pipeline für v1.0.0 vorbereitet, **kein Tag, Repo bleibt privat** bis Samuel freigibt.
- Tests grün (Typecheck, Lint, Build), Rauchtest bestanden, Version im Repo bleibt `0.1.0` bis zur Freigabe von Samuel (`1.0.0` erst per Release-PR nach der Endrunde).

## Bestand (aus M0 bis M2, wird genutzt)
- API: `app.ts` mit `/api/health`, `/api/setup-status`, `/api/metrics` (Bearer, `safeEqual`; liefert `datenbank`, `letzteAnmeldungAm`, `appVersion` aus `apps/api/package.json`, aber `aktivePersonen`, `kreise`, `letzterEintragAm`, `organisationsnameStimmt` = `null`), CSRF per Origin, `bodyLimit` 64 KB (Ausnahme Upload), Frame-Header `DENY`; `auth.ts` mit lokaler Funktion `reauth` (Passwort erneut oder Session ≤ 10 min, gleiche Zähler wie Login), `PUT /api/auth/password`, `/passkey/register-options` + `/register`; `recovery-codes.ts` (nur Einlösen, kein Neuerzeugen per Route); `media/*`, `collections.ts`, `share/*`, `rate-limit.ts`, `uploads.ts`.
- DB: `owner`, `credential`, `recovery_code`, `session`, `media`, `media_file`, `job`, `instance_profile` (Titel, Sprache, Embed-Richtlinie …), `collection(_item)`, `media_tag`, FTS5 `search_idx` mit `reindexMedia`/`rebuildSearchIndex`/`ensureSearchIndex`; Datei `${DATA_DIR}/hysocial.db` (WAL), Migrationen bis `0003`.
- Worker (`apps/worker`): Queue, Prozessoren, Heartbeat-Datei; gleiches Image.
- Web: Astro-Middleware (Header), `AdminLayout` (Navigation "Einstellungen" mit Badge "bald", Platzhalter in `admin/[section].astro`), `Switchers.astro` (Sprache, Hell/Dunkel/System über `data-theme-set`, `localStorage`), `tokens.css`, `500.astro`, `lib/server.ts` (`adminGuard`, `localeOf`), `lib/site.ts`; keine `404.astro`.
- Betrieb: `compose.yaml` (app, worker, caddy; `build: .`), `Dockerfile`, `docker/{start.sh,Caddyfile}`, CI (`ci.yml`, `release-please.yml`), `release-please-config.json`, Manifest `saas-instant.manifest.yaml`. Vertrag laut Manifest: `healthPath`, `setupStatusPath`, `metricsPath`; `docs/instance-contract.md` aus saas-instant liegt nicht lokal (siehe Frage 3).

## Entscheidungen (selbst getroffen)
| # | Entscheidung | Begründung |
|---|---|---|
| E1 | Archivformat = **unkomprimiertes ustar-TAR** (`hysocial-export-<datum>.tar`), eigener Writer/Reader in neuem Paket `packages/archive` (~150 Zeilen, nur `node:fs`/`node:crypto`/Streams). Dateinamen kurz (`manifest.json`, `README.txt`, `media/<publicId>/original.<ext>`), keine PAX/GNU-Langnamen; Größen ab 8 GiB per base-256 im Size-Feld. Keine Zip-Bibliothek. | Medien sind bereits komprimiert; TAR streamt ohne Zentralverzeichnis, ist mit jedem Systemwerkzeug lesbar ("offen"), Writer ist trivial. Zip bräuchte exakt gepinnte Bibliothek mit Angriffsfläche (Zip-Slip, Bomben). Der Reader akzeptiert **nur** das, was der Writer erzeugt. |
| E2 | `manifest.json` ist der **erste** Eintrag: `format: "hysocial-archive"`, `version: 1`, `exportedAt`, `appVersion`, Medien (publicId, Typ, Titel, Beschreibung, Sichtbarkeit, `publishedAt`, Folge/Staffel/explicit, Tags, Originaldatei: Name im Archiv, Größe, SHA-256, MIME nur als Hinweis), Sammlungen (publicId, Titel, Beschreibung, Sichtbarkeit, Medien-publicIds in Reihenfolge), Einstellungen (`instance_profile` ohne Besitzerbezug, Cover als publicId). Zod-Schema in `packages/archive`. | Einmal lesen, validieren, dann streamen; Version erlaubt spätere Formate. |
| E3 | **Keine Geheimnisse im Archiv**: kein `owner`, keine `credential`/`recovery_code`/`session`/`password_reset`, kein `password_hash`, keine `.env`, keine Statistik, keine Varianten (nur `original`). Sichtbarkeit `password` wird als `private` exportiert (Hinweis im Archiv-README und in der Oberfläche). | Plan-Vorgabe; Varianten sind ableitbar und halbieren die Größe. |
| E4 | Download in zwei Schritten: `POST /api/export/ticket` (Admin + CSRF + **Re-Auth** über die vorhandene `reauth`-Logik, 5/Stunde) liefert ein Einmal-Ticket (HMAC mit `SESSION_SECRET`, 60 s, an Session-ID gebunden, nach Nutzung verbrannt, im Speicher); `GET /api/export/download?ticket=` streamt per `ReadableStream`, `Content-Disposition: attachment`, `Cache-Control: no-store`, nur eine Ausgabe gleichzeitig (sonst `429`). Das Ticket erscheint in keinem Log. | Browser lädt nativ (kein Blob im Speicher bei GB-Dateien), Passwort steht nie in einer URL; eine gestohlene Session allein reicht nicht. |
| E5 | `reauth` wird aus `auth.ts` in `reauth.ts` ausgelagert (Fabrik mit `db`, `env`) und von Passwort-ändern, Passkey-Hinzufügen, Codes-Neuerzeugen, Export-Ticket und Import genutzt. Die Meldung `reauth` bekommt in der Oberfläche einen Dialog (schließt H4). | Eine Prüfung an einer Stelle, keine zweite Variante. |
| E6 | Import: `POST /api/import` (Admin + CSRF + Re-Auth per Header `x-reauth-password` bzw. frische Session, Body = TAR-Stream, kein Multipart). Ablauf: (1) Manifest lesen (≤ 16 MB), Zod-Validierung, Gesamtgröße ≤ `MAX_IMPORT_MB` (neu, Standard 20480), je Datei ≤ `MAX_UPLOAD_MB`; (2) je Eintrag Pfad gegen feste Regex `^media/[a-z2-7]{16}/original\.[a-z0-9]{1,5}$` und Manifest-Liste prüfen (kein `..`, kein `/` am Anfang, keine Symlinks/Hardlinks/Geräte/Verzeichnisse, doppelte Namen, Namen nicht im Manifest, Typflag nur `0`); (3) Datei in `${DATA_DIR}/tmp/import/<uuid>/`, Größe und SHA-256 gegen Manifest, danach `storage.put` unter **serverseitig neuem** Schlüssel (nie Archivname als Pfad); (4) **eine DB-Transaktion** legt `media` (`status='processing'`, neue UUID, `publicId` behalten falls frei, sonst neu), `media_file original`, `job`, Tags, Sammlungen, Einstellungen an; (5) kein `reindexMedia` im Import: importierte Medien starten als `processing`, den Suchindex pflegt der Worker beim Übergang auf `ready`. Der **Typ** kommt aus dem Archiv nur als Hinweis; der Worker prüft den Inhalt über den bestehenden Probe-Pfad (nie Client-MIME) und setzt bei Abweichung `failed`. Bei Abbruch/Fehler: tmp-Ordner und bereits abgelegte Storage-Objekte werden gelöscht, DB unverändert. | Zip-Slip, Größe, Typ und Atomarität an klar getrennten Stellen; Worker-Weg wiederverwendet, keine zweite Medienprüfung. |
| E7 | Import ist **additiv** (kein Überschreiben vorhandener Medien); Einstellungen werden nur übernommen, wenn der Nutzer das Häkchen "Einstellungen übernehmen" setzt (Standard an auf leerer Instanz). Verarbeitung nach dem Import läuft im Worker; die Verwaltung zeigt den Fortschritt über den vorhandenen Medienstatus. | Kein Datenverlust durch Fehlbedienung; Fortschritt ohne neuen Mechanismus. |
| E8 | Backups: Worker führt einmal pro Tag (und beim Start, wenn das letzte älter als 24 h ist) `VACUUM INTO '<datei>.partial'` aus, prüft die Kopie mit `PRAGMA integrity_check`, benennt um nach `${DATA_DIR}/backups/hysocial-<UTC-Zeit>.db`, Rechte `0600`, Rotation `BACKUP_KEEP` (Standard 7, `0` = aus). Die Funktion `runBackup(db, dir, keep)` ist auch als CLI (`pnpm --filter @hysocial/worker backup`) und über `docker compose exec worker …` aufrufbar. Log nur Dateiname und Größe. Medien-Verzeichnis wird **nicht** vom Code gesichert (dokumentiert: rsync/Storagebox-Snapshot/S3-Versionierung). Litestream als Option in der Doku, nicht eingebaut. | `VACUUM INTO` ist eine SQL-Zeile, WAL-konsistent und blockiert Schreiber nicht; kein neues Werkzeug. Der Backup-Ordner liegt im Volume `data` (gleiche Platte): schützt vor Fehlbedienung, nicht vor Plattenverlust, deshalb Doku zum Abholen. |
| E9 | Das Backup enthält Hashes und Passkey-Schlüssel (vertraulich). Es gibt **keinen** Download der Backup-Datei über das Web. Die Verwaltung zeigt nur Zeitpunkt, Größe und Anzahl des letzten Laufs (Worker schreibt `${DATA_DIR}/backups/status.json`). | Kleinere Angriffsfläche; Export (E4) ist der Weg für Nutzer. |
| E10 | Statistik: Tabelle `stat_daily(media_id, day, views, plays)` (`day` = UTC `YYYY-MM-DD`, PK `(media_id, day)`, cascade); Upsert `views = views + 1`. **Seitenaufruf**: `p/[id].astro` ruft serverseitig `POST /api/internal/hit/<publicId>`. **Wiedergabe**: Datei-Route zählt `plays` nur für Varianten `web`/`display`, nur bei Anfrage ohne `Range` oder mit `Range: bytes=0-…`, nur Status 200/206. Gezählt wird nur für `public`/`unlisted`/entsperrte `password`-Beiträge im Status `ready`, nie bei gültiger Besitzer-Session, nie bei `HEAD`. Embed-Seite und ihre Datei-URLs tragen `?e=1`, die Datei-Route zählt dann nicht. Keine Cookies, keine Zähler pro Besucher ("Aufrufe", nicht "Besucher"). | Plan-Vorgabe; keine Personenbeziehung speicherbar, weil nichts außer Medium/Tag/Zähler existiert. |
| E11 | Bot-Filter nur grob: `isBot(ua)` (Regex auf `bot|crawl|spider|slurp|facebookexternalhit|preview|monitor|curl|wget|python-requests|headless` und leerer UA); der UA wird ausgewertet und **nicht** gespeichert/geloggt. Der interne Endpunkt akzeptiert nur Aufrufe mit `x-internal: HMAC(SESSION_SECRET,"stats")` (Astro und API teilen die Env) und wird von Caddy mit `404` abgewiesen (`/api/internal/*`). Schutz gegen Aufblähen: höchstens 600 Zähler-Schreibvorgänge je Medium und Minute (Speicherzähler, ohne IP). | Zähler sind grob, dürfen aber nicht von außen per `curl` verfälscht werden; kein IP-Rate-Limit nötig. |
| E12 | Aufbewahrung 24 Monate (fester Wert `STATS_RETENTION_DAYS=730` im Code): Aufräumen beim API-Start und täglich im Worker (`DELETE … WHERE day < …`). Schalter `stats_enabled` in `instance_profile` (Standard an); aus = keine Zählung, vorhandene Zahlen bleiben sichtbar. Verwaltung zeigt je Beitrag Summe und die letzten 30 Tage (Liste/Sparkline aus Tokens, ohne Diagrammbibliothek) sowie Top-5 der Instanz. | Datensparsamkeit, abschaltbar, keine Abhängigkeit. |
| E13 | Kennzahlen: Schlüssel und Pfad bleiben **unverändert**; `aktivePersonen` = 1, wenn eine Session in den letzten 30 Tagen angelegt wurde, sonst 0 (Annahme, Frage 3); `letzterEintragAm` = `max(published_at)` der `ready`-Medien (ISO) oder `null`; `kreise` und `organisationsnameStimmt` bleiben `null`; `appVersion` = Version aus `apps/api/package.json` (release-please aktualisiert sie, Test vergleicht mit dem Manifest `.release-please-manifest.json`). Keine Titel, keine Namen, keine E-Mail. | Vertrag fest vorgegeben; nur Platzhalter füllen. |
| E14 | Themes: Spalte `instance_profile.theme` (`standard|warm|kontrast`, Standard `standard`). `Base.astro` setzt `data-skin="<theme>"` aus `/api/public/site`; `tokens.css` überschreibt unter `[data-skin="warm"]` bzw. `"kontrast"` nur Akzent-, Fläche- und Randtoken, je für Hell und Dunkel. Kein freies CSS, keine Upload-Schriften. Hell/Dunkel/System bleibt der bestehende Besucher-Umschalter. | Wenige, geprüfte Themes; Kontrast lässt sich als Test beweisen (Schritt 11). |
| E15 | Einstellungsseite `/admin/settings` ersetzt den Platzhalter in `admin/[section].astro`; Badge "bald" entfällt. Instanzname = `instance_profile.title` (dasselbe Feld wie "Show-Titel"; "Teilen" zeigt es weiter). `PUT /api/settings/site` bleibt, dazu `PATCH` mit Teilfeldern (`title`, `language`, `theme`, `statsEnabled`), damit die Einstellungsseite nicht alle Teilen-Felder kennen muss. Sprache der Instanz = Standard der Oberfläche für Besucher ohne eigene Wahl und Feed-Sprache; `DEFAULT_LOCALE` bleibt Rückfall. | Keine zweite Einstellungstabelle. |
| E16 | Neue Auth-Routen: `POST /api/auth/recovery-codes` (Re-Auth, ersetzt alle Codes in einer Transaktion, liefert die zehn Codes **einmalig** im Klartext, nie in Logs), `GET /api/auth/credentials` (Typ, Label, Datum, nie Secret) und `DELETE /api/auth/credentials/:id` (nur eigene, Re-Auth, nie die letzte Anmeldemöglichkeit). Passkey hinzufügen und Passwort ändern nutzen die vorhandenen Routen. | Kleinste Menge, die die Einstellungsseite braucht; Entfernen verhindert verwaiste verlorene Geräte. |
| E17 | Eigene 404: `pages/404.astro` (Base-Layout, `t("errors.notFound")`, Links Startseite/Suche, `noindex`, Status 404, **kein** Hinweis, ob etwas existiert). `admin/[section].astro` und alle `return new Response(null,{status:404})` in Seiten rendern sie per `Astro.rewrite("/404")`; API bleibt JSON `{error:"not_found"}`. Nicht öffentliche Beiträge liefern dieselbe Seite wie unbekannte IDs. | Schließt die M0-Lücke; gleiche Antwort schützt vor Existenzprüfung. |
| E18 | A11y-Prüfung als **Dev-Werkzeug**: neues Workspace-Paket `e2e/` (nicht im Image, `.dockerignore`) mit exakt gepinnten Dev-Abhängigkeiten `playwright` und `axe-core`. `pnpm a11y` (`BASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` aus Test-Env, nie im Repo) loggt auf einer **Testinstanz** ein, öffnet Liste `e2e/routes.json` (alle Ansichten, Hell/Dunkel, 375/768/1280 px), führt axe (WCAG 2.2 AA) aus und erzeugt einen Bericht (JSON + Text). Tastaturdurchlauf: Tab-Folge, sichtbarer Fokus, Skip-Link, kein Fokus-Fang, Dialoge per `Esc`. Dazu manuelle Checkliste `docs/a11y-checklist.md` (Screenreader, Zoom 200 %, `forced-colors`). Kontrast der Token-Paare je Theme und Modus als reiner Vitest-Test (`tokens-contrast.test.ts`, liest `tokens.css`, keine Browserabhängigkeit). Derselbe Playwright-Unterbau dient der End-E2E-Runde (virtueller WebAuthn-Authenticator über CDP für den Passkey-Ablauf). | Wiederholbar, kein Teil der Produktion; Playwright fehlte bisher als Lücke aus M0. |
| E19 | Installer `install.sh` (POSIX-`sh`, `set -eu`): prüft `docker`, `docker compose`, offene Ports 80/443, fragt (oder liest `--domain`) die Domain, erzeugt `.env` aus `.env.example` mit `openssl rand -hex 32` für `SETUP_TOKEN`, `METRICS_TOKEN`, `SESSION_SECRET`, `CONFIG_KEY` (Rechte `0600`), **fasst eine vorhandene `.env` nie an** (idempotent; ist sie unvollständig, bricht der Installer mit einer Liste der fehlenden Schlüssel ab, statt zu ergänzen), schreibt `APP_URL`, startet `docker compose up -d`, wartet auf `/api/health` und gibt den Setup-Link nur aus, wenn die `.env` in diesem Lauf neu angelegt wurde oder `--show-setup-link` gesetzt ist. Distribution: `curl -fsSLO <release>/install.sh`, SHA-256 steht im Release und in der README; die Doku zeigt "herunterladen, Prüfsumme vergleichen, lesen, ausführen", **kein** `curl | sh`. Option `--dry-run`. | Plan-Vorgabe; Geheimnisse werden nie in Logs oder Prozessliste gestellt. |
| E20 | Image-Verteilung: `release-please.yml` baut bei `release_created` Multi-Arch-Images und pusht `ghcr.io/gh-samk/hysocial:<x.y.z>`, `:<x.y>`, `:latest` (`docker/metadata-action`, Version = Release-Tag). `compose.yaml` bleibt mit `build: .` (saas-instant baut aus dem Repo); der Installer nutzt `docker/compose.image.yaml` (Override: `image:` statt Build, `pull_policy: always` nur für `latest`). Release-Assets (flach benannt): `install.sh`, `compose.yaml`, `Caddyfile`, `compose.image.yaml`, `env.example` und `SHA256SUMS` für alle. | Endnutzer ohne Build-Zeit, saas-instant unberührt. |
| E21 | Neue Abhängigkeiten: **keine** im Produktionsbaum. Nur Dev im Paket `e2e/` (`playwright`, `axe-core`, exakt gepinnt). TAR, Backup, Statistik, Themes, Installer mit Node/SQLite/`sh`. | ponytail. |

## Datenmodell (Drizzle-Migration `0004`, jede Tabelle mit `owner_id`, außer reine Zähler)
- `stat_daily`: `media_id` (cascade), `day` (text `YYYY-MM-DD`), `views` (int, 0), `plays` (int, 0); PK `(media_id, day)`, Index `(day)`. Kein `owner_id` nötig (über `media`), bewusst ohne weitere Spalten.
- `instance_profile` (+Spalten): `theme` (`standard|warm|kontrast`, Standard `standard`), `stats_enabled` (bool, Standard 1).
- Neue Env in `packages/config`: `MAX_IMPORT_MB` (1 bis 1 048 576, Standard 20480), `BACKUP_KEEP` (0 bis 365, Standard 7). `.env.example`, README, Caddy (`MAX_IMPORT_MB` für `/api/import`) nachziehen.
- Der Import ruft `reindexMedia` nicht: Medien starten als `processing`, der Worker füllt den Suchindex beim Übergang auf `ready`.

## Schritte

Reihenfolge: 1 (Design) parallel ab Start; 2, 3, 4, 8 parallel möglich; 5 nach 3; 6 nach 2, 3, 4; 7 nach 6; 9 nach 1, 2, 3; 10 nach 1, 5, 6, 7, 8; 11 nach 9, 10; 12 nach 8; 13 nach 6 bis 12; 14 zuletzt. Jeder Schritt endet mit grünem `pnpm test`, `typecheck`, `lint`. Tests wie in M2: reine Logik zuerst, dann `openDb(":memory:")` + `createApp(...).request(...)`.

### 1. Design-Spezifikation M3 (Designer, Skill `ui-ux-pro-max`)
- Ziel: `docs/design/m3-spec.md` + `copy.de/en.json`-Ergänzung, nur Tokens, Basis `design-spec.md`/`m1-spec.md`/`m2-spec.md`.
- Inhalt: Einstellungsseite (Abschnitte Konto: Passkey-Liste + Hinzufügen, Passwort ändern, Codes neu erzeugen mit Einmal-Anzeige und Kopieren/Speichern; Instanz: Name, Sprache, Theme mit Vorschau, Statistik-Schalter), Re-Auth-Dialog (Passwort oder "bitte neu anmelden"), Verwaltungsbereich "Daten" (Export mit Hinweis auf Größe und Geheimnisfreiheit, Import mit Datei, Häkchen, Fortschritt/Fehlerliste, Backup-Status), Statistik (Beitrag und Instanz: Summe, 30 Tage als Balken ohne Bibliothek, Tabellenalternative für Screenreader, Leerzustand "keine Daten"), drei Themes mit konkreten Tokenwerten je Hell/Dunkel (Kontrast vorgerechnet), 404-Seite, Zustände leer/laden/Fehler, Tastatur, Mobil/Tablet/Desktop.
- Abnahme: jede Ansicht aus 9 und 10 abgedeckt; Tokenpaare mit Verhältnis angegeben.
- Abhängig von: nichts. Oberfläche: ja.

### 2. Re-Auth-Baustein und Konto-API
- Ziel: E5 und E16.
- Dateien: `apps/api/src/reauth.ts` (aus `auth.ts` gelöst), `auth.ts` (Nutzung), `recovery-codes.ts` (`regenerate`), Routen `POST /api/auth/recovery-codes`, `GET /api/auth/credentials`, `DELETE /api/auth/credentials/:id`.
- DB: keine.
- Tests: bestehende Auth-Tests unverändert grün; Re-Auth: falsches Passwort `403 reauth` und Zähler steigt, frische Session ohne Passwort-Credential ok, alte Session `403`; Codes: alte Codes sofort ungültig, Klartext nur in der Antwort, in Datenbank nur Hash, Antwort `Cache-Control: no-store`; Credentials: keine `secret`-Felder, fremde ID `404`, letzte Anmeldemöglichkeit `409`, ohne Session `401`.
- Abnahme: H4 (`reauth`) auf API-Ebene eindeutig testbar.
- Abhängig von: M0. Oberfläche: nein.

### 3. Migration + Domänenlogik
- Ziel: Tabellen/Spalten und reine Regeln.
- Dateien: `packages/db/src/schema.ts`, Migration `0004` (Drizzle, kein FTS-Eingriff; prüfen, dass `search_idx` erhalten bleibt), `packages/config/src/env.ts` (+Test), `apps/api/src/ops/domain.ts`: `isBot`, `dayKey(date)`, `shouldCount({media, viewer, unlocked, variant, range, embed})`, `retentionCutoff(now)`, `THEMES`, `parseTheme`, `activePersons(lastSessionAt, now)`.
- Tests: Migration auf leerer und M2-DB, Suchindex nach Migration unverändert; `isBot` (Browser-UAs ja nein, `curl`, leerer UA, `Googlebot`, unbekannt = Mensch); `shouldCount`-Matrix (Sichtbarkeit × Besitzer × Variante × Range × Embed × `stats_enabled`); `dayKey` an UTC-Grenze; Env-Grenzen.
- Abnahme: Matrizen grün, Migration idempotent.
- Abhängig von: M2. Oberfläche: nein.

### 4. Archiv-Paket (TAR-Writer/-Reader, Manifest-Schema)
- Ziel: sicheres, streamendes Format ohne Fachlogik.
- Dateien: neu `packages/archive` (`tar.ts`: `writeEntry`, `readEntries(stream, limits)`; `manifest.ts`: Zod-Schema, `entryPathOk`).
- Tests: Rundlauf (Datei < 512 B, genau 512, 1 MB, 0 Byte, 9 GiB simuliert über Sparse-Stream mit base-256 Header); Reader lehnt ab: `../x`, `/etc/passwd`, `media/../..`, Backslash, Nullbyte, Symlink/Hardlink/Verzeichnis/PAX-Header, doppelter Name, Name nicht im Manifest, Größe ≠ Manifest, falsche Prüfsumme (Header-Checksumme und SHA-256), abgeschnittenes Archiv (Abbruch), Eintrag größer als Grenze, zu viele Einträge (> 100 000), Manifest > 16 MB oder nicht erster Eintrag; Gegenprobe mit System-`tar -tf` (`describe.skipIf` ohne `tar`); Speicherverbrauch bleibt bei 200 MB Stream konstant (kein Puffern, Test mit Zähler).
- Abnahme: Reader besteht alle Angriffsfälle ohne Datei außerhalb des Zielordners.
- Abhängig von: nichts. Oberfläche: nein.

### 5. Statistik-Zählung und Kennzahlen
- Ziel: E10 bis E13 am Server.
- Dateien: `apps/api/src/stats.ts` (Zählung, Aufräumen, `GET /api/stats` Admin: `?mediaId` oder Instanz, Zeitraum begrenzt), `POST /api/internal/hit/:publicId`, Einbindung in `media/files.ts` (Zählhaken nach erfolgreicher Antwort) und `app.ts` (Metrics), `apps/web/src/pages/p/[id].astro` (serverseitiger Aufruf mit UA-Weitergabe, kein Aufruf bei Besitzer-Cookie, `noindex`-Seiten ok), `embed/[id].astro` (`?e=1` an Datei-URLs, kein Hit), Worker-Tagesjob für Aufräumen.
- Tests: `p/<id>` zweimal → `views=2`, kein Eintrag mit IP/UA (Schema-Test: Tabelle hat genau die Spalten aus E10; Dump der DB enthält die Test-IP und den Test-UA **nicht**); Bot-UA zählt nicht; Besitzer zählt nicht; `private`/unfertig/`password` ohne Freigabe zählt nicht; Datei mit `Range: bytes=0-` zählt `plays` einmal, `bytes=1000-` nicht, Embed-URL nicht, `HEAD` nicht; interner Endpunkt ohne/mit falschem Header `404`; Deckel 600/min; `stats_enabled=false` zählt nicht; Aufräumen löscht alte Tage; Medium löschen entfernt Zähler; Metrics: Schlüsselmenge unverändert, `letzterEintragAm` nach Veröffentlichung gesetzt und ISO, `aktivePersonen` 1/0, `appVersion` = Version aus `package.json` = `.release-please-manifest.json`, ohne Token `401`, keine Titel/Namen im JSON.
- Abnahme: Rauchtest "Statistik" und "Kennzahlen".
- Abhängig von: 3. Oberfläche: nein.

### 6. Export
- Ziel: E1 bis E4.
- Dateien: `apps/api/src/ops/export.ts` (Manifest bauen, Stream), Routen `POST /api/export/ticket`, `GET /api/export/download`, Eintrag `app.ts`.
- Tests: ohne Session `401`; ohne Re-Auth `403 reauth`; Ticket fremder Session/abgelaufen/zweimal benutzt `404`; Ticket nicht in Antwort-Headern geloggt; zweiter gleichzeitiger Download `429`; Inhalt: Manifest zuerst, Originale mit korrekter SHA-256, `private`/`password` enthalten (Besitzerexport), **kein** Hash, keine `owner`-E-Mail, kein `SESSION_SECRET`/`CONFIG_KEY`/`SMTP_*` im Bytestrom (Suche nach den Testwerten); Varianten fehlen; Medium im Status `processing`/`failed` ausgelassen und im Manifest vermerkt; Abbruch des Clients beendet das Lesen (Handle geschlossen); 3 GB-Strom bleibt unter 100 MB RSS (Test mit Sparse-Quellen, nicht in CI-Pflicht).
- Abnahme: `tar -tf` listet das Archiv; `manifest.json` per `jq` lesbar.
- Abhängig von: 2, 3, 4. Oberfläche: nein.

### 7. Import
- Ziel: E6, E7; Umzug auf zweite Instanz.
- Dateien: `apps/api/src/ops/import.ts`, Route `POST /api/import` (vor `bodyLimit` einhängen wie Upload, eigenes Limit), Caddy-Block in Schritt 12 (kein `reindexMedia`, siehe E6).
- Tests: Rundlauf Export → Import in frische `:memory:`-DB: Medien, Tags, Sammlungen (Reihenfolge), Einstellungen, `publicId` erhalten; Kollision `publicId` → neu vergeben und Sammlung zeigt auf neue ID; Suche findet importierte öffentliche Beiträge erst nach dem Worker-Übergang auf `ready` (Index pflegt der Worker), `private` nicht; Job je Medium vorhanden, Worker-Lauf mit Fixtures macht `ready`; Archiv mit Textdatei als `original.mp4` → Worker setzt `failed` (Typ aus Probe); Angriffsfälle aus Schritt 4 über HTTP (`400`, nichts auf der Platte, nichts in DB, tmp leer); Datei > `MAX_UPLOAD_MB`, Gesamt > `MAX_IMPORT_MB` → `413`; abgebrochener Body → alles zurückgerollt, Storage leer; Manifest mit unbekannter `version` → `422`; fremdes Archivdatum `password_hash` im Manifest wird ignoriert; zweiter Import derselben Datei erzeugt Duplikate mit neuen IDs (additiv) ohne Absturz; ohne Re-Auth `403`.
- Abnahme: Rauchtest "Export/Import auf zweiter Instanz".
- Abhängig von: 6. Oberfläche: nein.

### 8. Backups
- Ziel: E8, E9.
- Dateien: `apps/worker/src/backup.ts` (`runBackup`, `rotate`), `index.ts` (Zeitgeber, Start-Prüfung), `backup-cli.ts`, `status.json`, `apps/api` Route `GET /api/backup/status` (Admin), `.env.example`.
- Tests: Backup einer DB mit Daten öffnet mit `openDb` und enthält dieselben Zeilen (Wiederherstellungsprobe) inklusive FTS-Zählung; läuft während paralleler Schreibzugriffe konsistent; Rotation behält genau N, löscht nie das neueste, ignoriert fremde Dateien; `.partial` bleibt nie zurück (Fehlerfall: Platte voll simuliert); Rechte `0600`; `BACKUP_KEEP=0` aus; Logzeile enthält keinen Inhalt/Geheimnis; Doppellauf am selben Tag erzeugt kein zweites Backup unter 24 h; Status ohne Backup → leerer Zustand.
- Abnahme: Wiederherstellung per Hand (Doku-Befehle) auf Testvolume gelingt.
- Abhängig von: nichts (Env aus 3 nutzen). Oberfläche: nein.

### 9. Oberfläche: Einstellungen, Themes, 404
- Ziel: E14, E15, E17; Konto und Instanz.
- Dateien: `pages/admin/settings.astro` (aus `[section].astro` entfernen), `components/{SettingsAccount,SettingsInstance,ReauthDialog,RecoveryCodes}.tsx`, `pages/404.astro`, `layouts/Base.astro` (`data-skin`), `styles/tokens.css` (Themes), `lib/site.ts` (Theme), `AdminLayout.astro` (Badge "bald" entfernen), `PATCH /api/settings/site` in `share/profile.ts`, i18n de/en.
- Tests: Logik in `lib/` (Re-Auth-Ablauf, Code-Format/Kopieren, Theme-Validierung); `PATCH` ändert nur gesendete Felder, ungültiges Theme `400`, Titel leer `400`; `404`-Seite: Status 404, `noindex`, gleiche Antwort für unbekannte ID und `private`-Beitrag; Middleware-Header auch auf 404; `hardcoded.test.ts` und Schlüsselparität de/en grün; `Switchers` unverändert nutzbar mit Skins.
- Abnahme: Passkey hinzufügen, Passwort ändern (alle Sessions beendet), Codes neu erzeugen, Theme wechselt öffentlich sofort; H4 zeigt Dialog.
- Abhängig von: 1, 2, 3. Oberfläche: ja.

### 10. Oberfläche: Daten (Export/Import/Backup) und Statistik
- Ziel: Bedienung von 5 bis 8.
- Dateien: `pages/admin/data.astro`, `components/{ExportPanel,ImportPanel,BackupStatus,StatsPanel,StatBars}.tsx`, Einbau der Beitragsstatistik in `admin/media/[id].astro` und Übersicht `admin/index.astro`, `lib/ops.ts` (reine Logik: Dateigröße-Hinweise, Fehlerabbildung, 30-Tage-Reihe auffüllen), Navigation, i18n.
- Inhalt: Import per `fetch` mit `ReadableStream` bzw. XHR-Fortschritt, Abbrechen-Schaltfläche, Fehlerliste aus API-Codes; Export-Schaltfläche löst Ticket + nativen Download aus.
- Tests: Logik (Lücken in der Tagesreihe, Summen, Fehlerabbildung, Größenformat); keine neue Abhängigkeit; `hardcoded.test.ts` grün.
- Abnahme: Export herunterladen, Import auf zweiter Instanz, Statistikwerte nach Seitenaufruf sichtbar, Backup-Status sichtbar.
- Abhängig von: 1, 5, 6, 7, 8. Oberfläche: ja.

### 11. Barrierefreiheits-Prüfung als Skript
- Ziel: E18.
- Dateien: `e2e/` (`package.json`, `a11y.mjs`, `keyboard.mjs`, `routes.json`, `seed.mjs` legt Testinstanz-Daten über die API an), Wurzel-Skript `pnpm a11y`, `docs/a11y-checklist.md`, `apps/web/src/styles/tokens-contrast.test.ts`, `.dockerignore`, CI-Job nur für den Kontrasttest (Teil von `pnpm test`).
- Tests: Kontrasttest für alle Token-Paare (Text, Fokusring ≥ 3:1, Rand-UI) × 3 Themes × Hell/Dunkel; `a11y.mjs` selbst mit einer absichtlich defekten Fixture-Seite ("fängt axe den Fehler?"); Lauf gegen Testinstanz liefert Bericht, Exit-Code ≠ 0 bei `serious|critical`.
- Abnahme: Bericht ohne schwere Verstöße; Befunde (falls vorhanden) in `docs/plans/m3-rauchtest-ergebnis.md` mit Zuordnung.
- Abhängig von: 9, 10. Oberfläche: nein (Prüfwerkzeug).

### 12. Installer, Compose-Image, Caddy
- Ziel: E19, E20.
- Dateien: `install.sh`, `docker/compose.image.yaml`, `docker/Caddyfile` (`/api/import` ohne Puffer mit `MAX_IMPORT_MB`, `/api/export/download` ohne Puffer, `/api/internal/*` → `404`), `compose.yaml` (`MAX_IMPORT_MB` an Caddy), `.env.example`, `shellcheck`-Lauf in CI.
- Tests: `shellcheck` sauber; Bats-freier Shell-Test (`install.sh --dry-run` in leerem Ordner, zweiter Lauf ändert nichts, vorhandene `.env` bleibt byte-gleich, fehlendes Docker → klare Meldung und Exit ≠ 0, Geheimnisse nie auf stdout/`ps`); `docker compose config` mit und ohne Override gültig; `caddy validate` (im `caddy:2`-Image) für die Caddyfile.
- Abnahme: frische Maschine/Ordner: Installer → `docker compose up` → `/api/health` ok → Setup-Link einmal ausgegeben.
- Abhängig von: 8 (Env). Oberfläche: nein.

### 13. DE/EN-Doku
- Ziel: Betreiber können installieren, sichern, wiederherstellen, aktualisieren.
- Dateien: `README.md` (Aufbau, Installer mit Prüfsumme, Links), `docs/betrieb.md` (Update: `docker compose pull && up -d`, Migrationen laufen beim Start, Rollback über Backup; Troubleshooting: Health, Setup-Token, Caddy/HTTPS, Port, Upload-Limits, Worker-Heartbeat, Suchindex neu), `docs/backup.md` (Backup, Rotation, Wiederherstellung Schritt für Schritt, `.env` getrennt sichern, Medien separat, Litestream-Option), `docs/storage.md` (lokal, Storagebox, S3, Hinweis SQLite nie auf Netzwerk-Mount), `docs/export-import.md` (Format, Umzug, Grenzen), `docs/datenschutz-betreiber.md` (was gespeichert wird: Zähler ohne Personenbezug, Sessions, IP nur flüchtig im Rate-Limit, keine Cookies für Besucher außer Passwortfreigabe, Embed ohne Tracking, Feeds, Hinweis: Verantwortlichkeit und Impressum/Datenschutzerklärung liegen beim Betreiber, kein Rechtsrat), `CONTRIBUTING.md` ("bis M3 bleibt es bei 0.x" aktualisieren, Testanleitung `pnpm a11y`), `SECURITY.md` ("neueste 0.x" → neueste Version, unterstützte Versionen, Meldeweg). Je Datei zwei Abschnitte (Deutsch, English), gleiche Gliederung.
- Tests: Linkprüfung der relativen Verweise per Skript (`docs/links.test.ts`), Befehle der Backup-Doku werden in Schritt 8/12 real ausgeführt (Abnahme), Prettier grün.
- Abnahme: Haiku führt "Wiederherstellung" nach Doku auf Testvolume aus.
- Abhängig von: 6 bis 12. Oberfläche: nein.

### 14. Release-Vorbereitung v1.0.0
- Ziel: Pipeline bereit, nichts veröffentlicht.
- Dateien: `release-please-config.json` (Prüfung: `bump-minor-pre-major` bleibt bis 1.0; `release-as` nicht dauerhaft setzen; `extra-files` auch `package.json` Wurzel falls nötig; `changelog-sections` DE/EN-tauglich), `.release-please-manifest.json` (Konsistenz mit `package.json`-Versionen prüfen und auf `0.1.0` belassen, bis Samuel freigibt), `.github/workflows/release-please.yml` (Job `image` und Release-Assets nach E20, `permissions: packages: write`, nur bei `release_created`), `ci.yml` (Test `shellcheck`, `docker build` bleibt), `CHANGELOG.md` (von release-please erzeugt; keine Handpflege), `docs/STATUS.md`.
- Tests: `release-please` Trockenlauf (`--dry-run` über `release-please`-CLI oder Konfig-Validierung gegen Schema), Versionstest (Wurzel, `apps/api`, Manifest identisch), Workflow-Lint (`actionlint` in CI), Image baut für amd64/arm64 (nur CI).
- Abnahme: Release-PR würde `1.0.0` mit `Release-As: 1.0.0`-Footer bilden (Commit **nicht** gesetzt); kein Tag, kein Push von Images, Repo bleibt privat.
- Abhängig von: alle. Oberfläche: nein.

## Rauchtest

### A. HTTP-Teil (Haiku-Tester, `curl`/Node, ohne Browser; Instanz mit M2-Stand + Testdaten wie in M2, Re-Auth über Test-Passwort)
1. **Kennzahlen**: `/api/metrics` ohne/mit falschem Token `401`; mit Token alle sieben Schlüssel wie im Vertrag, `appVersion` = `package.json`, `letzterEintragAm` ISO, `aktivePersonen` 1 nach Login, keine Titel/Namen; `/api/health`, `/api/setup-status` unverändert.
2. **Statistik**: `p/<id>` dreimal mit Browser-UA, einmal mit `curl`-UA → `views=3`; Datei `web` komplett laden → `plays=1`, Teilabruf ab Byte 1000 → unverändert; Embed-Seite und ihre Datei → unverändert; `private`/`password`-Beitrag ohne Freigabe → keine Zeile; Besitzer-Aufruf zählt nicht; `POST /api/internal/hit/...` von außen und über Caddy `404`; `sqlite3 hysocial.db .dump` enthält weder Test-IP noch Test-UA noch Hash.
3. **Export**: ohne Session `401`; ohne Re-Auth `403`; mit Re-Auth Ticket → Download; `tar -tf` listet `manifest.json` zuerst; `sha256sum` der Originale stimmt; im Archiv kein `argon2`, kein `SESSION_SECRET`, kein `CONFIG_KEY` (`grep -a`); Ticket zweimal verwenden → `404`.
4. **Import auf zweiter Instanz** (zweiter Compose-Stack oder zweite `DATA_DIR`): Archiv importieren; Medien, Tags, Sammlungen, Einstellungen vorhanden; Worker verarbeitet; Suche findet `public`; `password`-Beitrag ist `private`; Links `/p/<publicId>` gleich.
5. **Bösartige Archive** (Skript erzeugt sie): `../evil`, absoluter Pfad, Symlink, doppelter Eintrag, falsche SHA-256, abgeschnitten, 100 000 Einträge, Typ-Täuschung (`original.mp4` ist Text) → je `400`/`413`/`422`, keine Datei außerhalb `tmp`/Storage, DB unverändert, `tmp/import` leer; Typ-Täuschung endet im Worker als `failed`.
6. **Backup**: Worker-Backup ausführen; Datei `0600`; `sqlite3 <datei> "pragma integrity_check"` = `ok`; Rotation mit `BACKUP_KEEP=2` und vier Läufen; Wiederherstellung nach `docs/backup.md` auf Testvolume, Instanz startet, Daten stimmen.
7. **Einstellungen/Konto-API**: Passwort ändern ohne/mit falschem aktuellen Passwort `403 reauth`; Codes neu → alte Codes `401` bei Wiederherstellung; Credentials-Liste ohne Secret; letzten Zugang löschen `409`; `PATCH /api/settings/site` mit `theme=evil` `400`.
8. **404**: `/gibt-es-nicht`, `/p/unbekannt`, `/p/<private-id>` → gleicher Status 404 und gleiche Länge der Seite; `/admin/unbekannt` → 404 ohne Login-Leck.
9. **Installer**: `install.sh --dry-run` in leerem Ordner; echter Lauf; zweiter Lauf ändert `.env` nicht; `docker compose up`, `/api/health` ok; Setup-Link nur einmal ausgegeben.
10. **Doku/Release**: Linktest, Versionstest, `docker compose config`, `caddy validate`, `shellcheck`, `actionlint`.

### B. Browser-Teil (End-E2E-Runde, Playwright/Chrome, Testinstanz)
Einstellungsseite komplett bedienen (Tastatur), Re-Auth-Dialog, Theme-Wechsel × Hell/Dunkel/System in allen Ansichten bei 375/768/1280 px, Export im Browser herunterladen (Fortschritt/Abbruch), Import mit Fortschritt und Fehlerliste, Statistik-Anzeige (Diagramm und Tabellenalternative), 404-Seite, Embed zählt nicht (Netzwerk-Tab), `pnpm a11y` und `keyboard.mjs` ohne schwere Verstöße.

## Was die End-E2E-Runde abdecken soll (Haiku führt aus, Sonnet bewertet Fehlschläge; ein Lauf nach M3 für alle Meilensteine)
- **Browser-Prüfung aller Oberflächen** (M0 bis M3), Mobil/Tablet/Desktop, Hell/Dunkel, drei Themes: Setup, Login/Recovery/Reset, Verwaltung (Medien, Upload mit Abbruch/Fortsetzen, Sammlungen, Teilen, Einstellungen, Daten), öffentliche Seiten (Start, Typ-Bereiche, Beitrag, Reel-Vollbild, Sammlungen, Tags, Suche), Embed, 404/500. Offene Punkte aus STATUS: Überschrift bei 768 px, Teilen-Dialog, Fokus über `data-focus-first`, Kopf-Navigation bei 1024 px, Sammlungs-Raster mit Nummern.
- **Passkey mit echtem Gerät** (Samuel) plus virtueller Authenticator in Playwright; Passkey hinzufügen/entfernen, Anmeldung mit Passkey, Rückfall Passwort und Wiederherstellungscode.
- **Docker-Build und `docker compose up`** auf sauberer Maschine (amd64, möglichst auch arm64): ffmpeg und sharp im Image, Worker-Heartbeat, Health, Volume bleibt nach Neustart, Update-Lauf mit Migration `0004`.
- **Caddy-Validierung**: `caddy validate`, echtes HTTPS (öffentliche Testdomain), Uploads über Caddy (großes Video, Abbruch/Fortsetzen), Export/Import-Streaming ohne Puffer, `/api/internal/*` gesperrt, Header-Weitergabe (`frame-ancestors`, keine Doppel-Header auf `/embed/*`).
- **Podcast-Validatoren** (aus M2 offen): Apple-Podcasts-/Podbase-Regeln, W3C Feed Validator für alle Feeds, Abonnieren und Abspielen in einer echten Podcast-App inkl. Vorspulen (Range).
- **Einbetten in fremder Seite** (anderer Ursprung): `any`/`list`/`off`, Autoplay, Cookies, Drittanfragen, Frame-Blockade für `/p`, `/admin`, `/login`; oEmbed-Konsument.
- **Sichtbarkeit am Dateipfad** (M1-Rauchtest, offen): alle vier Stufen, Signaturen, Range, `private` fremd `404`.
- **Offene M1/M2-Befunde** aus `m1-rauchtest-ergebnis.md`/`m2-rauchtest-ergebnis.md`: Verifizieren, dass W1 (Suchindex-Abgleich), W2 (oEmbed `rich`) und H1 bis H4 behoben bzw. dokumentiert sind; PUT items mit fremder Medien-ID, Last über 40 parallele Anfragen.
- **Export/Import-Umzug** zweier echter Instanzen, **Backup-Wiederherstellung**, **Installer** auf frischer VM, **Statistik** mit realen Aufrufen.

## Was die Fable-Sicherheitsrunde abdecken soll (am Schluss, Findings → FIX Sonnet → Nachprüfung Haiku)
- **Neu in M3**: Zip-Slip und TAR-Parser (Pfad, Typflags, base-256, Größen, Bomben, Abbruch, tmp-Aufräumen), Import-Transaktion/Rollback, Typprüfung nur im Worker, Index-Pflege nur im Worker (Import ruft `reindexMedia` nicht), Export: Re-Auth, Ticket (Bindung, Einmaligkeit, Logs, Caddy-Access-Logs mit Query), Geheimnisfreiheit des Archivs, gleichzeitige Downloads, Statistik (keine personenbezogenen Daten, UA/IP nirgends gespeichert oder geloggt, interner Endpunkt und Caddy-Sperre, Verfälschung, Embed-Ausnahme), Backups (Rechte, Pfade, Log-Inhalt, `.partial`), Re-Auth-Umbau (Zähler, Brute Force, Session-Alter), Recovery-Codes-Neuerzeugung (Klartext nur einmal), Credentials-Löschen (letzter Zugang), Themes/`PATCH` (Validierung, kein freies CSS), 404 (Existenzorakel), Installer (Rechte, Geheimnisse in Prozessliste/Log, Idempotenz, Prüfsummenweg), Release-Workflow (Rechte, Secrets, Image-Tags).
- **Querschnitt aller Meilensteine**: Auth (Passkey/Passwort/Recovery/Reset, Rate-Limit nur im Prozessspeicher), CSRF/Origin, Sessions, Datei-Auslieferung und Sichtbarkeitsmatrix, signierte URLs, tus-Upload (Pfad, Größe), ffmpeg-Aufruf (Argumente, Timeout), Feeds/XML-Injection, FTS-Injection, oEmbed, Frame-Header und `embed_origins`, Host-Header, Abhängigkeiten (`pnpm audit`), Docker-Image (Benutzer, Pakete), `.env`-Handling, Logs ohne Geheimnisse.
- **Bekannte Lücken aus STATUS** bewerten: In-Memory-Rate-Limit pro Prozess, `/reset` zählt vor der Prüfung, tsx-Betrieb mit devDependencies im Image.

## Annahmen
- Annahme: TAR (unkomprimiert) ist als "offenes Archiv" ausreichend; kein Zip, keine Komprimierung.
- Annahme: Der Export enthält nur Originale; Import erzeugt Varianten im Worker neu (dauert, dokumentiert).
- Annahme: `password`-Beiträge werden als `private` exportiert (kein Hash im Archiv).
- Annahme: Import ist additiv; Besitzer, Zugangsdaten und Statistik werden nie importiert.
- Annahme: Statistik standardmäßig an, Aufbewahrung 24 Monate, abschaltbar.
- Annahme: Backups liegen auf demselben Volume; Abholen/Kopieren ist Sache des Betreibers.
- Annahme: Themes `standard`, `warm`, `kontrast`; Namen und Farben legt der Designer in Schritt 1 fest.
- Annahme: `aktivePersonen` = 1 bei Anmeldung in den letzten 30 Tagen, sonst 0.
- Annahme: Version im Repo bleibt `0.1.0` (0.4.0 entfällt); der Release-PR für `1.0.0` entsteht erst nach der Endrunde und Freigabe.

## Offene Fragen an Samuel (nicht blockierend, Annahme gilt sonst)
1. Soll die Statistik standardmäßig an sein (Annahme: ja, nur Zähler ohne Personenbezug, in den Einstellungen abschaltbar) oder zuerst aus?
2. Dürfen die Docker-Images bei Freigabe öffentlich auf `ghcr.io/gh-samk/hysocial` liegen (Annahme: ja, erst zusammen mit der Repo-Freigabe; bis dahin nur lokaler Build und Installer-Test mit `build`)?
3. Stimmt die Bedeutung der Kennzahlen mit `docs/instance-contract.md` in saas-instant überein (Annahme: `aktivePersonen` = 1 bei Anmeldung in 30 Tagen, `kreise`/`organisationsnameStimmt` bleiben `null`, Schlüsselnamen unverändert)? Bitte gelegentlich gegenlesen; Abweichung wäre eine Zeile in Schritt 5.

## Risiken
- **TAR-Reader als Sicherheitsgrenze**: Eigenbau mit kleiner Angriffsfläche, aber einziger Parser für fremde Daten. Gegenmaßnahmen: nur erzeugtes Format zulassen, Pfad-Regex statt Bereinigung, kein Schreiben außerhalb eines frisch angelegten Ordners, Fuzz-Fälle in Schritt 4, Fable-Prüfung.
- **Importdauer und Plattenbedarf**: Original + Neuverarbeitung + tmp (kurz doppelt). Limits `MAX_IMPORT_MB`/`MAX_UPLOAD_MB`, Platzprüfung vor dem Start (`statfs`), klare Fehlermeldung, Doku-Hinweis.
- **Export großer Archive**: lange Verbindungen hinter Caddy/Proxys; kein Puffern, ein Download gleichzeitig; Abbruch räumt auf. Ticket-URL kann in Proxy-Zugriffslogs landen (Caddy loggt standardmäßig keine Zugriffe; in der Doku erwähnen, Ticket lebt 60 s und ist einmalig).
- **Statistik-Verfälschung und Zählfehler**: Seitenaufrufe über SSR zählen auch Link-Vorschau-Bots mit unbekanntem UA; bewusst grob, kein Anspruch auf Genauigkeit. Datei-Wiedergabe über Range kann Player doppelt auslösen; Regel "nur Start bei Byte 0" ist eine Näherung. In der Verwaltung als "Aufrufe/Wiedergaben (ca.)" benennen.
- **Backup auf gleicher Platte**: schützt nicht vor Plattenverlust; Doku und Verwaltungshinweis, Litestream/Offsite als Option. Backup-Datei ist vertraulich.
- **`reauth`-Umbau** berührt den Login-Pfad: Auth-Tests dürfen sich nicht ändern (Regressionsschutz), Zähler-/Deckel-Logik bleibt am selben Ort.
- **Themes vs. Kontrast**: jedes Theme in jedem Modus muss AA halten; Kontrasttest bricht den Build, nicht erst die Endrunde.
- **Playwright im Repo**: große Dev-Abhängigkeit, Browser-Download in CI; nur im Paket `e2e/`, nicht im Image und nicht im Pflicht-CI (nur der Kontrasttest läuft dort).
- **Release-Pipeline im privaten Repo**: GHCR-Push und Release-Assets sind erst bei Freigabe real testbar; bis dahin Trockenläufe, danach erster Echtlauf mit Samuel zusammen.
- **Migration `0004` und FTS**: `drizzle-kit generate` kennt `search_idx` nicht; Migration im Review prüfen, Test sichert den Index.
- **Installer verändert Rechner des Nutzers**: kein `sudo`, keine Dockerinstallation, nur Dateien im Zielordner; `--dry-run` zeigt vorab alles.
