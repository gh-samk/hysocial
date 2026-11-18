# M1 – Kern

Ziel: Samuel lädt Bilder, Reels, Langvideos und Podcasts hoch (mit Fortsetzen), ein Worker erzeugt Vorschauen und Web-Formate, Beiträge haben vier Sichtbarkeitsstufen und sind per Suchmaschine/Link-Vorschau auffindbar. Anonyme Zähler (M3), Teilen/RSS/oEmbed/Sammlungen/Suche (M2) gehören nicht hierher.

## Ergebnis (Definition of Done)
- Upload eines Bildes, Reels, Videos und Podcasts im Browser; Abbruch und Fortsetzen funktionieren.
- Worker (eigener Container) liefert Thumbnails/Poster und ein Web-Format; kein ffmpeg im API-Request.
- Dateien werden ausschließlich über die API mit Rechteprüfung ausgeliefert; Direktzugriff auf Dateipfade fremder Rechte ergibt `404`.
- Vier Typ-Bereiche mit ruhiger Rasteransicht (kein Autoplay, keine Endlosschleife), optionaler Reel-Vollbildmodus.
- Beitragsseite mit Open Graph, Twitter-Card, schema.org; `sitemap.xml`, `robots.txt`.
- Verwaltung: hochladen, bearbeiten, Sichtbarkeit ändern, löschen.
- Tests grün (Typecheck, Lint, Build), Rauchtest (unten) bestanden, `docker compose up` startet App + Worker + Caddy.
- Version `0.2.0` (kein Tag ohne Freigabe).

## Bestand (aus M0, wird genutzt)
Hono-API (`apps/api`: `app.ts`, `auth.ts`, `session.ts`, `rate-limit.ts`, `password.ts`, `safe-equal.ts`), Astro + React (`apps/web`: `AdminLayout`, `lib/server.ts` mit `adminGuard`, Seite `admin/[section]` mit Platzhalter `media`), `packages/db` (Drizzle, `openDb` migriert beim Start, WAL), `packages/config` (zod-Env), `packages/i18n` (de/en + Test gegen hartkodierten Text), Tokens in `apps/web/src/styles/tokens.css`. CSRF: Origin-Prüfung bei Nicht-GET, `bodyLimit` 64 KB auf `/api/*` (für Upload-Route auszunehmen).

## Entscheidungen (selbst getroffen)
| # | Entscheidung | Begründung |
|---|---|---|
| E1 | Upload mit `@tus/server` (+ `@tus/file-store`) in Hono unter `/api/uploads`, Client `tus-js-client`. Upload-ID wird serverseitig vergeben (`randomUUID`, = `media.id`), nie vom Client. | Protokoll (Fortsetzen, HEAD/PATCH) ist fremder, getesteter Code; eigene Route wäre ~150 Zeilen Risiko. Server-ID schließt Pfad-Traversal (Altcode-Lehre) aus. |
| E2 | Temporäre Upload-Dateien in `${DATA_DIR}/tmp/uploads` (lokal, nie Netzwerk-Mount); nach Abschluss legt der Worker das Original über den Storage ab. | Atomares Verschieben, kein Teil-Upload auf dem Mount. |
| E3 | Storage-Schnittstelle `put(key, stream) / get(key, {range}) / stat / delete / presignGet?` mit zwei Adaptern: `local` (Verzeichnis `MEDIA_DIR`, auch Storagebox-Mount) und `s3` (`@aws-sdk/client-s3` + Presigner). Schlüssel nur serverseitig `media/<mediaId>/<variant>.<ext>`, nie Dateinamen des Nutzers (kollisionsfrei). | Kleinste Lösung, deckt beide Ziele. |
| E4 | Auslieferung immer über `GET /api/files/:mediaId/:variant`: Rechteprüfung, dann lokal Stream mit Range-Unterstützung, bei S3 `302` auf kurzlebige Presigned-URL (60 s). Caddy bleibt reiner Proxy. | Eine Stelle für Rechte; CDN/X-Accel später möglich. |
| E5 | Queue = SQLite-Tabelle `job`, Worker pollt (2 s), Übernahme per atomarem `UPDATE … WHERE status='queued'`, `locked_at`-Timeout für Abstürze, max. 3 Versuche. Kein Redis. | Keine neue Infrastruktur. |
| E6 | Worker als zweiter Compose-Dienst (`worker`), gleiches Image, anderer Befehl, gemeinsames Volume `/data`. ffmpeg/ffprobe per `child_process.spawn` (Argument-Array, keine Shell, Timeout, Ausgabe begrenzt). Bilder mit `sharp` (EXIF/GPS wird entfernt, WebP). | Trennung wie im Gesamtplan; spawn ist die kleinste ffmpeg-Anbindung. |
| E7 | Ausgabeformate: Bild → `thumb` (480 px) + `display` (1600 px) WebP + Original behalten (nur für den Besitzer abrufbar, da es Metadaten wie GPS enthält; öffentlich 404). Video/Reel → MP4 H.264/AAC (`+faststart`, max 1080p) + Poster-JPG. Podcast → m4a (AAC) + optionales Cover. **Kein HLS in M1** (optional später). | HLS ist im Gesamtplan "optional"; MP4 mit Range reicht für Start. |
| E8 | Beitrags-URL `/p/<publicId>` mit zufälliger ID (16 Zeichen, ~80 Bit, base32). Bei "nur per Link" ist die ID das Geheimnis. Dateien werden unter derselben ID adressiert. | Einfach, nicht erratbar, kein Slug-Konflikt. |
| E9 | Passwort-Beiträge: `POST /api/media/:publicId/unlock` (Rate-Limit pro IP + Medium, argon2id wie `password.ts`) setzt ein signiertes Cookie (HMAC mit `SESSION_SECRET`, Ablauf 12 h, an `publicId` gebunden). Die Seite (SSR) prüft das Cookie und bettet **signierte Datei-URLs** (`?exp&sig`, 2 h) ein; die Datei-Route prüft nur Signatur oder Besitzer-Session. | Ein Mechanismus für Dateien; Cookie nur für Seiten. |
| E10 | Fremde Zugriffe auf `private`/nicht fertige Medien antworten `404` (nicht `403`), damit Existenz nicht verraten wird. `Cache-Control: private, no-store` für alles außer `public`; `X-Robots-Tag: noindex` für `unlisted`/`password`. | Altcode-Lehre (private Medien erreichbar). |
| E11 | Links (OG, Sitemap, Canonical, Signaturen) nutzen ausschließlich `APP_URL`, nie den Host-Header. | Altcode-Lehre. |
| E12 | Typ-Bereiche sind Routen `/images`, `/reels`, `/videos`, `/podcasts` (Anzeigenamen per i18n). Paginierung mit "Mehr laden"-Schaltfläche, keine Endlosschleife. | Ruhig, barrierefrei, ohne Scroll-Magie. |
| E13 | Upload-Grenzen per Env: `MAX_UPLOAD_MB` (Annahme 4096), erlaubte Typen anhand `ffprobe`/`sharp`-Ergebnis, nicht anhand Client-MIME. Bei Ablehnung wird Original gelöscht. | Schutz vor Fehlformaten. |

## Datenmodell (Drizzle-Migrationen, jede Tabelle mit `owner_id`)
- `media`: `id` (UUID, = tus-ID), `owner_id`, `public_id` (unique), `type` (`image|reel|video|podcast`), `title`, `description`, `visibility` (`public|unlisted|password|private`, Standard `private`), `password_hash` (nullable), `status` (`uploading|processing|ready|failed`), `error` (kurzer Code), `width`, `height`, `duration_ms`, `size_bytes`, `created_at`, `published_at`, `updated_at`. Index `(owner_id, type, status, visibility, published_at)`.
- `media_file`: `id`, `owner_id`, `media_id` → `media` (cascade), `variant` (`original|thumb|display|web|poster|cover`), `storage_key`, `mime`, `size_bytes`, `width`, `height`. Unique `(media_id, variant)`.
- `job`: `id`, `owner_id`, `media_id` (cascade), `kind` (`process`), `status` (`queued|running|done|failed`), `attempts`, `locked_at`, `run_after`, `error`, `created_at`.
- Neue Env (in `packages/config`): `MEDIA_DIR` (Standard `${DATA_DIR}/media`), `STORAGE_DRIVER` (`local|s3`), `S3_ENDPOINT/REGION/BUCKET/ACCESS_KEY/SECRET_KEY` (nur bei `s3` Pflicht), `MAX_UPLOAD_MB`.

## Schritte

Reihenfolge: 1 → 2 → 3 → 4; 5 → 6 nach 2; 7 nach 3; 8 (Design) parallel ab Start; 9 nach 7+8; 10 nach 3+8; 11 nach 2; 12 zuletzt. Jeder Schritt endet mit grünem `pnpm test`, `typecheck`, `lint`. Tests: Vitest, reine Logik zuerst (Funktionen ohne I/O), dann Integration mit `openDb(":memory:")` und `createApp(...).request(...)`.

### 1. Env + Storage-Paket
- Ziel: Speicherschicht mit zwei Adaptern, Konfiguration validiert.
- Dateien: neu `packages/storage` (`src/index.ts`, `local.ts`, `s3.ts`, `keys.ts`), `packages/config/src/env.ts` (+Test).
- DB: keine. API: keine.
- Tests: `keys.ts` baut nur Schlüssel aus `mediaId` (UUID-geprüft) + Variante aus Whitelist, lehnt `../`, Schrägstriche, Nullbytes ab; Local-Adapter verlässt `MEDIA_DIR` nie (Symlink/`..`-Test), Range-Lesen, Überschreiben ausgeschlossen; S3-Adapter gegen Fake (Presign enthält Ablauf); Env: s3-Felder nur zusammen, `MAX_UPLOAD_MB` Grenzen.
- Abnahme: `put`/`get`/`delete` mit beiden Adaptern (S3 gegen MinIO nur optional lokal, in CI Fake).
- Abhängig von: M0. Oberfläche: nein.

### 2. Datenmodell + Medien-Domäne
- Ziel: Tabellen und reine Logik für Typen, Status, Sichtbarkeit.
- Dateien: `packages/db/src/schema.ts` + Migration (`pnpm db:generate`), `apps/api/src/media/domain.ts` (`publicId()`, `canView(media, viewer, grant)`, Statusübergänge, Typ-Prüfung aus Probe-Ergebnis).
- DB: `media`, `media_file`, `job`.
- Tests: `canView`-Matrix (4 Stufen × Besitzer/Fremder/mit gültiger Signatur/ohne, Status `ready` vs. andere), `publicId` Länge/Alphabet/Eindeutigkeit, ungültige Statusübergänge werden abgelehnt, Migration läuft auf leerer und auf M0-DB.
- Abnahme: Migration idempotent; Matrix vollständig grün.
- Abhängig von: 1. Oberfläche: nein.

### 3. Signierte URLs + Datei-Auslieferung mit Rechteprüfung
- Ziel: einzige Stelle, die Dateien herausgibt.
- Dateien: `apps/api/src/media/signing.ts` (HMAC-SHA256, konstante Zeit via `safe-equal`), `apps/api/src/media/files.ts`, Einbindung in `app.ts`.
- API: `GET /api/files/:mediaId/:variant` (+ `Range`, `HEAD`); `mediaId` ist `publicId`, nicht die interne UUID; Variante aus Whitelist.
- Tests: Signatur gültig/abgelaufen/manipuliert/fremdes Medium; Zugriffsmatrix pro Stufe (öffentlich ohne Login `200`, unlisted `200` mit Header noindex, password ohne Signatur `404`, private fremd `404`, private als Besitzer `200`, `processing` fremd `404`); Range `206`; Header `Cache-Control`; Pfad-Traversal im Parameter `404`; S3-Adapter → `302`.
- Abnahme: Rauchtest-Punkt "Direktzugriff" automatisiert in Tests.
- Abhängig von: 1, 2. Oberfläche: nein.

### 4. tus-Upload
- Ziel: fortsetzbarer Upload, legt `media`-Zeile an.
- Dateien: `apps/api/src/uploads.ts`, `app.ts` (Route vor `bodyLimit` einhängen, Limit nur dort aufheben), `Dockerfile` unberührt.
- API: `/api/uploads` (tus: `OPTIONS`, `POST`, `HEAD`, `PATCH`, `DELETE`), nur mit Admin-Session + Origin-Prüfung. Metadaten: `type`, `filename` (nur Anzeige, nie Pfad). Bei Abschluss: `media.status='processing'`, `job` angelegt.
- Tests: ohne Session `401`; Metadaten ungültig → `400`; Upload-ID stammt vom Server, `../x`/fremde ID als Pfad `404`; `Upload-Length` > `MAX_UPLOAD_MB` abgelehnt; Teil-Upload + `HEAD` + Rest-`PATCH` ergibt vollständige Datei (Fortsetzen); nach Abschluss Job vorhanden; Abbruch (`DELETE`) räumt Datei und Zeile auf.
- Abnahme: Beim Test liegt kein Pfad aus Nutzereingabe im Dateisystem.
- Abhängig von: 2. Oberfläche: nein.

### 5. Worker-Gerüst (Queue, Lebenszyklus)
- Ziel: eigener Prozess, der Jobs sicher übernimmt.
- Dateien: neu `apps/worker` (`src/index.ts`, `queue.ts`, `run.ts`), Workspace-Eintrag, Skript `start`.
- Logik: `claimNext(db, now)` atomar, `locked_at`-Timeout (10 min) gibt hängende Jobs frei, `attempts` ≤ 3, danach `failed` + `media.status='failed'` mit Fehlercode; sauberes Beenden (`SIGTERM`).
- Tests: zwei parallele Claims → genau einer gewinnt; Timeout-Freigabe; Fehlerpfad setzt Status; Wiederholung nur bei `run_after` ≤ jetzt.
- Abnahme: Worker mit Dummy-Prozessor verarbeitet Job gegen Datei-DB.
- Abhängig von: 2. Oberfläche: nein.

### 6. Prozessoren (Bild, Video/Reel, Podcast)
- Ziel: fertige Varianten im Storage, `media.status='ready'`.
- Dateien: `apps/worker/src/process/{image,video,audio,probe}.ts`, `ffmpeg.ts` (spawn-Hülle: Argument-Array, Timeout, Abbruch, begrenzte stderr).
- Logik: `buildVideoArgs(probe)`, `buildPosterArgs`, `buildAudioArgs` als reine Funktionen; `parseProbe(json)` leitet Typ/Dauer/Maße ab und lehnt Fremdformate ab (z. B. Bild als Video, Reel länger/quer wird trotzdem akzeptiert, nur Kennzeichnung Typ gilt aus Upload).
- Tests: Argument-Builder (Snapshot), Probe-Parser mit Fixtures, Bild-Prozessor mit kleiner Testdatei (EXIF-GPS entfernt, Maße stimmen), ffmpeg-Integration nur wenn `ffmpeg` vorhanden (`describe.skipIf`).
- Abnahme: Testvideo (5 s) ergibt `web` + `poster`; kaputte Datei ergibt `failed` mit Code, Original wird gelöscht.
- Abhängig von: 3 (Storage), 5. Oberfläche: nein.

### 7. Verwaltungs-API
- Ziel: Liste, Detail, Bearbeiten, Löschen, Entsperren.
- Dateien: `apps/api/src/media/routes.ts`, `app.ts`.
- API: `GET /api/media?type&status&cursor` (Admin), `GET/PATCH/DELETE /api/media/:id` (Titel, Beschreibung, Sichtbarkeit, Passwort; Wechsel auf `password` verlangt Passwort), `POST /api/media/:id/retry`, `POST /api/media/:publicId/unlock`, öffentlich `GET /api/public/media?type&cursor` und `GET /api/public/media/:publicId` (nur `public`/`unlisted`-Direktaufruf bzw. mit Signatur/Cookie, nur `ready`).
- Tests: alle Routen ohne Session abgewiesen; öffentliche Liste enthält nie `unlisted/password/private/nicht fertig`; Passwort nur gehasht gespeichert, nie in Antworten; falsches Passwort zählt ins Rate-Limit; `DELETE` entfernt Dateien und Zeilen; Sichtbarkeitswechsel invalidiert nichts anderes als erwartet (alte Signaturen auf `private` ergeben `404`).
- Abnahme: Rauchtest "Sichtbarkeit wechseln" über API reproduzierbar.
- Abhängig von: 3, 4. Oberfläche: nein.

### 8. Design-Spezifikation M1 (Designer, Skill `ui-ux-pro-max`)
- Ziel: `docs/design/m1-spec.md` + Texte `copy.de/en.json` (Ergänzung), nur Tokens aus `tokens.css`, keine Magic Numbers, Abweichungen begründet (ruhig, kein Druck, kein Autoplay, Systemschriften).
- Inhalt: Rasteransicht (Spalten 2/3/4 je Breite, Seitenverhältnisse je Typ, Titel unter dem Bild, keine Zähler/Badges), Typ-Navigation, Beitragsseite je Typ (Bild, Player, Audio), Passwortseite, Vollbildmodus Reels (Bedienung per Tippen, Pfeile, Tastatur, Escape; startet erst nach Tippen, kein Loop, kein Auto-Weiter; `prefers-reduced-motion`), Admin: Liste mit Statuschips (nie nur Farbe), Upload-Bereich (Drag&Drop + Dateiwahl, Fortschritt, Pause/Fortsetzen, Fehler), Bearbeiten-Formular, Sichtbarkeit mit Erklärung je Stufe, Lösch-Bestätigung, Leer-/Lade-/Fehlerzustände, Mobile/Tablet/Desktop, Hell/Dunkel, Tastatur, Fokus, Kontrast.
- Abnahme: Spezifikation deckt jede Ansicht aus Schritt 9/10 ab.
- Abhängig von: nichts (parallel). Oberfläche: ja.

### 9. Verwaltungs-Oberfläche
- Ziel: Hochladen, Liste, Bearbeiten in `/admin/media`.
- Dateien: `apps/web/src/pages/admin/media/{index,[id]}.astro`, `components/{UploadPanel,MediaList,MediaEditForm}.tsx`, `lib/upload.ts` (tus-Wrapper), i18n-Texte (de/en), Anpassung `admin/[section].astro` (Platzhalter entfällt für `media`).
- Tests: Logik in `lib/` (Statustext, Fortschrittsberechnung, Validierung Passwort bei Sichtbarkeit) als Vitest; i18n-Test (`hardcoded.test.ts`) bleibt grün.
- Abnahme: Datei hochladen → Zeile erscheint mit `processing` → `ready` (Aktualisierung per Nachladen alle paar Sekunden, nicht per Dauer-Animation).
- Abhängig von: 7, 8. Oberfläche: ja (Spec aus 8).

### 10. Öffentliche Seiten
- Ziel: Startseite, Typ-Bereiche, Beitragsseite, Passwortseite, Reel-Vollbild.
- Dateien: `apps/web/src/pages/{index,images,reels,videos,podcasts}.astro`, `pages/p/[id].astro`, `components/{MediaGrid,Player,ReelViewer}.tsx` (Inseln nur wo nötig: `client:visible`/`client:load` für Player und Vollbild), `lib/server.ts` (öffentliche Abrufe). Seiten lesen Cookie für Passwort-Beiträge und holen signierte URLs vom Server.
- Tests: Logik für Raster-Seitenverhältnisse, Navigation im Vollbild (Index-Rechnung, Rand, kein Wrap), Auswahl der Player-Variante je Typ; keine `autoplay`/`loop`-Attribute (Test über gerenderte Komponenten).
- Abnahme: Rauchtest "Beitrag ansehen"; Seiten laufen ohne JavaScript soweit möglich (Raster, Bild, Texte).
- Abhängig von: 3, 7, 8. Oberfläche: ja.

### 11. SEO: Open Graph, schema.org, Sitemap, robots
- Ziel: Auffindbarkeit nur für `public`.
- Dateien: `apps/web/src/lib/seo.ts` (reine Funktionen `ogTags`, `jsonLd`, `robotsMeta`), `pages/sitemap.xml.ts`, `pages/robots.txt.ts`, `layouts/Base.astro` (Slots für Head).
- Logik: `public`: `og:title/description/image/url/type`, `twitter:card`, JSON-LD `ImageObject|VideoObject|AudioObject`; `unlisted/password`: `noindex,nofollow`, Titel ja, Bild nur bei `unlisted`; `password` zeigt generische Vorschau ohne Titel-Details. JSON-LD wird gegen `</script>`-Ausbruch escaped. URLs aus `APP_URL`. Sitemap nur `public`+`ready` (bis 50.000 Einträge, sonst Abschnitt). `robots.txt`: `Disallow: /admin`, `/api/`, `Sitemap:`-Zeile.
- Tests: Tag-Matrix pro Sichtbarkeit; Host-Header-Manipulation ändert keine URL; Escaping mit bösartigem Titel; Sitemap enthält nie nicht-öffentliche Beiträge.
- Abnahme: Rauchtest "OG-Vorschau".
- Abhängig von: 2 (7 für Daten). Oberfläche: nein (nur Head).

### 12. Docker, Compose, Abschluss
- Ziel: M1 als Container lauffähig.
- Dateien: `Dockerfile` (ffmpeg/ffprobe, sharp-Laufzeit), `compose.yaml` (`worker`, Volume `/data` gemeinsam; Hinweis: `MEDIA_DIR` auf Storagebox-Mount möglich), `.env.example`, `saas-instant.manifest.yaml`, README (Upload-Limits, Storage-Einstellung), `Caddyfile` (keine Pufferung/Zeitlimit für `/api/uploads`), `docs/STATUS.md`.
- Tests: `docker compose up` auf sauberer Maschine; Worker-Healthcheck (Heartbeat in `/data`); Rauchtest durchlaufen.
- Abnahme: Rauchtest vollständig.
- Abhängig von: alle. Oberfläche: nein.

## Rauchtest (Prüfer mit Browser, Instanz frisch mit M0-Setup)
1. **Upload Bild**: `/admin/media` → JPG (mit GPS-EXIF) hochladen → Status `processing` → `ready`; Titel setzen; Thumbnail sichtbar; heruntergeladenes Anzeigebild enthält keine GPS-Daten.
2. **Upload Video + Fortsetzen**: großes Video starten, Netzwerk trennen/Seite neu laden, Upload setzt fort; danach `ready`, Poster sichtbar, Wiedergabe nur nach Klick (kein Autoplay, kein Loop). Gleiches kurz mit Reel und Podcast (m4a/mp3).
3. **Beitrag ansehen**: Stufe `public` setzen → `/p/<id>` ohne Login in privatem Fenster; Typ-Bereiche zeigen das Raster; "Mehr laden" statt Endlosscrollen; Reel-Vollbild per Schaltfläche, Pfeiltasten, Escape; Tastatur- und Mobil-Bedienung.
4. **Sichtbarkeit wechseln**: `unlisted` (erreichbar nur per Link, nicht in Liste/Sitemap, Meta `noindex`), `password` (Passwortseite, falsch → Fehler, richtig → Inhalt, nach Ablauf wieder gesperrt), `private` (fremd `404`), zurück auf `public`.
5. **Direktzugriff auf Dateipfad**: im privaten Fenster `/api/files/<id>/web` und `/original` für jede Stufe aufrufen: `web` liefert nur bei `public`/`unlisted`, `/original` nie für Fremde; `password` ohne Signatur, `private`, Entwurf, unbekannte oder manipulierte ID (`../`) liefern `404`. Eine abgelaufene/geänderte Signatur wird abgelehnt. Versuch auf Datei im Storage-Pfad (`/data/media/...`) per URL: nicht erreichbar.
6. **Embed/OG-Metadaten**: Quelltext von `/p/<id>` (public): `og:*`, `twitter:card`, JSON-LD (gültiges JSON), kanonische URL = `APP_URL`; Anfrage mit gefälschtem `Host`-Header ändert keine URL; `unlisted/password`: `noindex`; `/sitemap.xml` enthält nur öffentliche Beiträge; `/robots.txt` sperrt `/admin` und `/api/`.
7. **Löschen**: Beitrag löschen → Seite `404`, Dateien weg (`/data/media` leer für die ID).
8. **Worker-Ausfall**: Worker stoppen, Upload ansehen (bleibt `processing`), Worker starten → wird fertig.

## Gesamttests und Prüfablauf
- Pro Schritt Selbsttests des Programmierers; Rauchtest (Haiku) nach Schritt 12; gebündelte E2E-Runde und Fable-Sicherheitsrunde erst nach M3 (siehe STATUS).
- Besonderer Prüffokus Sicherheit: Rechtematrix Datei-Route, Signaturen, Pfade/IDs, Upload-Limits, ffmpeg-Argumente (kein Nutzer-String im Befehl), Passwort-Rate-Limit.

## Annahmen
- Annahme: Originale bleiben im Storage (Speicher gegen Qualität); Löschen entfernt alles.
- Annahme: `MAX_UPLOAD_MB` Standard 4096; Reels sind Videos ohne Längenbegrenzung (Kennzeichnung nur durch Typ).
- Annahme: Eine Seitenansicht ohne JavaScript soll Raster und Texte zeigen, Player und Vollbild brauchen JS.
- Annahme: Nur ein Besitzer, keine Rollen; `owner_id` überall gesetzt, aber nicht abgefragt.
- Annahme: Podcast-Metadaten (Folge, Staffel, Show-Titel) und Sammlungen kommen in M2.
- Annahme: Rate-Limit bleibt im Speicher pro Prozess (wie M0); der Worker braucht keines.

## Offene Fragen an Samuel (nicht blockierend, Annahme gilt sonst)
1. Sollen Originale (Bilder/Videos) dauerhaft behalten werden (Annahme: ja, kostet Speicher) oder nur das Web-Format?
2. Welches Speicherziel zuerst produktiv: Storagebox per Mount (Annahme) oder S3-Anbieter? Beides wird gebaut; S3 getestet nur mit MinIO.
3. Maximale Upload-Größe und gewünschte Höchstauflösung (Annahme 4 GB, 1080p)?

## Risiken
- **SQLite von zwei Containern**: API und Worker nutzen dieselbe WAL-Datei auf demselben Host-Volume (funktioniert, solange kein Netzwerk-Mount). Mitigation: Test mit parallelem Schreiben; Rückfall = Worker als zweiter Prozess im selben Container.
- **ffmpeg-Last/Dauer** auf kleinem Server: Jobs seriell (ein Worker, ein Job), Timeout, Fortschritt nur als Status.
- **Große Uploads durch Proxys** (Caddy/Coolify-Limits, Zeitlimits): tus mit Chunks (Standard 8 MB) umgeht Limits; im Rauchtest auf der echten Instanz prüfen.
- **Rechte-Lücke durch zweiten Auslieferungsweg** (z. B. Caddy `file_server`): bewusst keiner; Prüfer testet Pfade direkt.
- **S3-Presigned-URL leakt** (Weiterleitung): 60 s Gültigkeit, nur nach Rechteprüfung; Hinweis in README.
- **sharp/ffmpeg im amd64-Image** nie gebaut (offen seit M0): Build in CI für `linux/amd64` ergänzen.
- **Passwort-Seiten schwach per Brute-Force**: Rate-Limit pro IP und Medium, argon2id, Mindestlänge 8.
