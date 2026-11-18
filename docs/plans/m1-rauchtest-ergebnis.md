# M1 Rauchtest: Ergebnis

Stand: Commit `5bf3548` (main). Prüfung: 2026-11-18. Prüfer: team-tester (Rauchtest, nur HTTP/curl und Node-Skripte, kein Browser).

Umgebung: lokal, macOS, Node 24.18, ffmpeg (Homebrew). Frische Daten im Scratchpad. API auf Port 3101, Worker, Web (Astro-Node) auf Port 4331, Proxy auf Port 8099 als Ersatz für Caddy (hängt X-Forwarded-For an, wie Caddy). `APP_URL=http://localhost:8099`, `COOKIE_SECURE=false` (nur HTTP). Setup per Passwort-Verfahren. Secrets und Testpasswörter stehen nur im Scratchpad.

**VERDICT: FAIL**. Offen sind K1 (GPS im öffentlich abrufbaren Original) und W1 (kein canonical-Link). Der Rest des Rauchtests besteht.

## Findings

### KRITISCH
- [K1] `apps/worker/src/process/image.ts` und `apps/worker/src/run.ts` (das Original ist der unveränderte Upload, Variante `original`), `apps/api/src/media/files.ts` (Original wird für `public` ausgeliefert). Das öffentlich abrufbare Original trägt GPS-Koordinaten. Beleg: `GET /api/files/zt4i67rlxersv25v/original` ohne Login liefert 200 `image/jpeg`. Die Bytes sind identisch zur hochgeladenen Datei, und der EXIF-Block enthält einen GPS-IFD (Tag 0x8825). Das Anzeigebild `display` (ohne Login 200) enthält keinen EXIF-Block. Warum kaputt: Jeder mit dem Link liest den Aufnahmeort aus dem Original, obwohl `docs/plans/M1-kern.md` E6 "EXIF/GPS wird entfernt" vorgibt. Der Test `apps/worker/src/process/image.test.ts` fixiert die Lücke sogar mit "Vorbedingung: Original trägt GPS". Fix: Original für Bilder ohne EXIF/GPS speichern (Kopie über sharp ohne Metadaten), für Video und Audio die Metadaten vor dem Speichern entfernen, oder das Original nur dem Besitzer ausliefern (dann E7 anpassen). Test: Variante `original` enthält keinen GPS-IFD.

### WARNUNG
- [W1] `apps/web/src/layouts/Base.astro`, `apps/web/src/lib/seo.ts`. Es gibt keinen `<link rel="canonical">`. Rauchtest-Punkt 5 verlangt "kanonische URL = APP_URL". Beleg: Der Quelltext von `/p/zt4i67rlxersv25v` (public) enthält og:*, twitter:card und JSON-LD, aber kein canonical. `grep -rn canonical apps/web/src` findet nichts, und kein Test prüft es. Fix: `<link rel="canonical" href="{APP_URL}/p/{publicId}">` auf den Beitragsseiten (mindestens für `public`) und ein Test in `seo.test.ts`.

### HINWEIS
- [H1] `apps/api/src/media/routes.ts` (PATCH), `packages/db/src/schema.ts:100`. `published_at` wird nirgends geschrieben, nur gelesen. "Veröffentlicht am", JSON-LD `uploadDate` und Sitemap-`lastmod` nehmen deshalb das Anlagedatum. Fix: beim ersten Wechsel auf `public` oder `unlisted` setzen, oder die Spalte entfernen.
- [H2] `apps/api/src/uploads.ts` (`titleFrom`). Der Dateiname `../../etc/passwd.jpg` wird als Titel `../../etc/passwd` gespeichert (201). Der Pfad wird nie benutzt, das Escaping in der Oberfläche ist korrekt. Pfadtrennzeichen im Titel trotzdem entfernen.
- [H3] Astro escapt `"`, `&` und `'` in Attributen korrekt. `<` und `>` bleiben in Attributwerten (og:title, alt) roh. Ein Ausbruch ist nicht belegt: JSON-LD escapt `<` als `<`, `<h1>` und `<title>` sind escaped.
- [H4] `packages/db/src/index.ts`. Es gibt keinen expliziten `busy_timeout`. better-sqlite3 nutzt 5000 ms als Default (`node_modules/.pnpm/better-sqlite3@13.2.0/node_modules/better-sqlite3/lib/database.js:40`). Die Parallelprobe zeigte keine Sperrfehler. Den Wert explizit setzen, damit er nicht von einer Bibliotheksversion abhängt.
- [H5] `apps/api/src/media/routes.ts` (DELETE). Das leere Verzeichnis `media/<uuid>` bleibt nach dem Löschen stehen. Unschädlich.
- [H6] Pfadnormalisierung. `/api/files/../../api/health` liefert 200, weil der Server auf `/api/health` normalisiert. Es ist keine Datei, und der Befund ist harmlos.

## Abnahmekriterien (Rauchtest-Punkte 1 bis 9)
Quelle ist `docs/plans/M1-kern.md`, Abschnitt Rauchtest. Der Auftrag `.claude/.team/auftrag.md` fehlt im Repo.

- [ ] 1 Upload, Varianten, GPS, Fehlerfall: nicht erfüllt, weil das Original GPS enthält (K1). Alles andere erfüllt.
- [x] 2 Fortsetzen nach Abbruch (Offset per HEAD, Rest per PATCH, Ergebnis ready)
- [x] 3 Sichtbarkeit: public, unlisted, password, private, Rate-Limit
- [x] 4 Direktzugriff auf Dateien (Rechte, Signaturen, Traversal, Header)
- [ ] 5 SEO: nicht erfüllt, weil der canonical-Link fehlt (W1). Alles andere erfüllt.
- [x] 6 Löschen (DB, Dateien, Seite 404)
- [x] 7 Worker-Ausfall (processing bleibt, nach Neustart ready)
- [x] 8 Admin ohne Session 401, ohne CSRF 403, 413-Grenze
- [x] 9 Parallelität ohne "database is locked"

## Ergebnisse je Punkt

### 1 Upload, Varianten, GPS, Fehler
- tus: POST 201, PATCH 204 bei Bild, Video, Reel, Podcast und kaputter Datei.
- Status: uploading, processing, ready. Ein Bild war nach ca. 2 s ready, ein 60-s-Video mit 1920x1080 nach ca. 4 s.
- Varianten: Bild `display` (webp), `thumb` (webp), `original` (jpeg). Video `web` (mp4), `poster` (jpg), `original`. Reel 720x1280 ready. Podcast `web` (m4a), `cover` (jpg), `original` (mp3).
- Anzeigebild ohne GPS: PASS. sharp meldet keinen EXIF-Puffer, der Parser findet keinen EXIF-Block.
- Original ohne GPS: FAIL, siehe K1.
- Kaputte Datei (300 KB Zufall, `.mp4`): `failed` mit `error: "corrupt"`. Der Worker läuft danach weiter (nachfolgende Jobs "fertig"). `data/tmp/uploads` ist danach leer. PASS.
- Zusatz Typfehler: Podcast als `video` gemeldet, `failed: type_mismatch`. Bild als `video`, `failed: unsupported_format`. Video als `image`, `failed: not_image`. PASS.

### 2 Fortsetzen
- Video 113352 Byte, Chunk 40000 Byte. Nach dem ersten Chunk abgebrochen.
- HEAD liefert 200, `Upload-Offset: 40000`, `Cache-Control: no-store`.
- Rest per PATCH ergibt Offset 113352, Status ready. PASS.
- Nicht geprüft: Netzabbruch und Seitenneuladen im Browser.

### 3 Sichtbarkeit (ohne Login)
- Liste `GET /api/public/media`: vor dem Befüllen nur das öffentliche Bild. Nach Testbefüllung 25 öffentliche Bilder. Paginierung 24 plus 1, insgesamt 25 eindeutige IDs. Ein kaputter Cursor liefert 400. Unlisted, password und private fehlen in der Liste.
- `GET /api/public/media/<id>`:
  - public: 200, `Cache-Control: private, no-store`.
  - unlisted: 200 mit `X-Robots-Tag: noindex`.
  - password ohne Cookie: 404.
  - password mit falschem Passwort: 401 (`credentials`).
  - 6. Fehlversuch: 429 (`rate_limited`, 15 min). Ein gefälschter X-Forwarded-For änderte nichts.
  - richtiges Passwort: 204 mit `Set-Cookie: unlock-<id>; HttpOnly; SameSite=Lax; Max-Age=43200`. Danach mit Cookie 200. Die 429-Sperre gilt auch für das richtige Passwort.
  - Cookie mit korrekter Signatur, aber abgelaufen: 404. Cookie mit altem Passwort-Hash: 404. Cookie eines anderen Beitrags: 404.
  - private: 404.
  - Das Passwort taucht in keiner Antwort auf.
- Web `/p/<id>`: public 200. unlisted 200 mit `noindex`. password ohne Cookie 404 (Gate-Seite, noindex). password mit gültigem Cookie 200 (noindex). private 404.
- Ergebnis: PASS.
- Nicht geprüft: die echten 12 Stunden bis zum Ablauf des Cookies (über abgelaufene, korrekt signierte Cookies geprüft).
- Stufenwechsel: public auf private liefert `/p/` 404, die Datei 404, und eine alte signierte URL ebenfalls 404.

### 4 Direktzugriff `/api/files/<publicId>/<variante>`
- public (ohne Login): display, thumb, original jeweils 200. Range `bytes=0-99` liefert 206 mit `content-range: bytes 0-99/16810`. `bytes=-50` liefert 206. `bytes=999999999-` liefert 416. Mehrfach-Ranges liefern 200 mit ganzer Datei.
- unlisted: web, poster, original jeweils 200, Range 206, `X-Robots-Tag: noindex`.
- password:
  - ohne Signatur: web, poster, original jeweils 404.
  - gültige Signatur: 200, Range 206.
  - Signatur für `web` auf `poster`: 404.
  - manipulierte Signatur: 404.
  - abgelaufene Signatur: 404.
  - verändertes `exp`, leeres `exp`, nicht numerisches `exp`: jeweils 404.
  - Signatur eines anderen Mediums: 404.
- private: web, cover, original jeweils 404. Auch mit eigener gültiger Signatur 404.
- processing (Worker gestoppt): display, thumb, original jeweils 404. uploading: web 404.
- Traversal und Varianten (`curl --path-as-is`): alle 404. Getestet wurden `../`, `%2e%2e%2f`, `..%2f..%2fdata%2fhysocial.db`, doppelt kodiertes `%252e%252e%252f`, `original%2F..%2F..%2Fx`, `..%2Foriginal`, `original.jpg`, `ORIGINAL`, `%00`, `evil`, Schrägstrich am Ende, die interne UUID als ID und `media/<uuid>/web.mp4`.
- Storage-Pfade über den Web-Host (`/media/...`, `/data/media/...`): 404.
- Header: `x-content-type-options: nosniff`, `content-security-policy: default-src 'none'; sandbox`, `accept-ranges: bytes`. `cache-control: public, max-age=300` nur für public, sonst `private, no-store`. `x-robots-tag: noindex` für nicht public.
- Ergebnis: PASS, mit K1 als offenem Befund zum Original.

### 5 SEO
- `/p/zt4i67rlxersv25v` (public): `og:site_name`, `og:title`, `og:description`, `og:url` (APP_URL), `og:type`, `twitter:card` (summary_large_image), `og:image` (Anzeigebild), `og:image:alt`, `meta description`. Ein JSON-LD-Block, parsbar, `@type` ImageObject.
- canonical: FEHLT, siehe W1. FAIL.
- Host-Header `evil.example.com`: `og:url` und `og:image` unverändert. `X-Forwarded-Host` wirkt nicht. PASS.
- unlisted: `<meta name="robots" content="noindex,nofollow">` und `X-Robots-Tag: noindex`. Kein JSON-LD.
- password und private: 404 mit noindex und ohne Vorschau-Tags. PASS.
- Titel mit `</script><img src=x onerror=alert(1)>"&'`: JSON-LD bleibt parsbar (`<`), `<h1>` und `<title>` escaped. Die Attribute enthalten den Text, aber mit `&quot;`, `&amp;`, `&#39;`. Kein Ausbruch. PASS (siehe H3).
- `/sitemap.xml`: 200, `application/xml`. 25 `<url>`-Einträge, genau die 25 öffentlichen Beiträge. Unlisted, password und private fehlen. `?page=0` und `?page=abc` liefern 404.
- `/robots.txt`: `Disallow: /admin`, `Disallow: /api/`, `Sitemap:`-Zeile. PASS.

### 6 Löschen
- DELETE eines bereiten, privaten Podcasts: 204.
- DB vorher: media 1, media_file 3, job 1. Nachher: 0, 0, 0.
- Storage: `media/<uuid>/` leer (das Verzeichnis bleibt, H5).
- Danach `/p/<id>` 404, `/api/public/media/<id>` 404, `/api/files/<id>/web` 404.
- Upload-Abbruch per DELETE: 204. Die Datei und die `.json` im `tmp/uploads` sind weg, die Zeile ist weg.
- PASS.
- Nicht geprüft: Löschen während laufender Verarbeitung.

### 7 Worker-Ausfall
- Worker per SIGTERM gestoppt, Log `[worker] beendet`.
- Bild hochgeladen (204). Status blieb 15 s lang `processing`. Dateiroute 404, Liste ohne den Beitrag.
- Worker neu gestartet: `ready` nach ca. 3 s, Log "job ... fertig". PASS.
- Nicht geprüft: SIGTERM mitten in einem Job (siehe unten, Prozesse und Berechtigung).

### 8 Admin-Routen
- Ohne Session: GET-Liste, GET-Detail, PATCH, DELETE, POST retry, POST /api/uploads und PATCH auf Upload jeweils 401.
- Mit Session, ohne CSRF-Token: PATCH, DELETE, POST retry und POST /api/uploads jeweils 403. Falscher Origin 403, falsches Token 403. GET ohne Token 200.
- 413 mit `MAX_UPLOAD_MB=5`:
  - deklarierte Länge 6 MB: 413, `Maximum size exceeded`.
  - deklarierte Länge 5 MB + 1 Byte: 413.
  - Anlegen mit 4 MB und PATCH-Body 6 MB: 413 `too_large`. Es entstand keine Zeile.
- Zusätzlich: 100-KB-JSON an `/api/auth/login` liefert 413 (64-KB-Grenze).
- PASS.
- Nicht geprüft: Caddy-Grenze `request_body max_size` (Caddy lief nicht).

### 9 Parallelität
- Während `processing` (60-s-Video 1920x1080): 10 Lesezugriffe und 10 Titel-Schreibzugriffe parallel. Alle 200. Lesestatus `processing`. Danach `ready`.
- `locked` oder `busy` in den API- und Worker-Logs: keine Treffer. PASS.
- Nicht geprüft: Last über 20 gleichzeitige Anfragen.

## Checks
- `pnpm build` → Exit 0 (Web: `astro build` erfolgreich).
- `pnpm test` → Exit 0. 36 Testdateien, 305 Tests grün.
- `pnpm typecheck` → Exit 0 (alle Pakete einschließlich `astro check` der Web-App).
- `pnpm lint` → Exit 0 (eslint und prettier).
- Die Tests decken K1 und W1 nicht ab (siehe oben).

## Nicht geprüft
- Browser-Punkte: Reel-Vollbild, Pfeiltasten, Escape, Klick auf "Mehr laden", kein Autoplay, Mobile, Netzwerk trennen und Seite neu laden, Passwortseite in der Oberfläche.
- Caddy (Limits, Pufferung), Docker und Compose (Image, Healthcheck, Volume), Storagebox-Mount, S3.
- GPS in den Originalen von Video und Audio. Bei den Originalen gilt K1 dort wahrscheinlich ebenso, da sie unverändert gespeichert werden.
- Passwort-Ablauf nach 12 Stunden in Echtzeit.
- Abbruch des Workers mitten im Job (Freigabe über `release`). Diese Probe wurde vom Berechtigungsklassifikator abgelehnt und deshalb nicht ausgeführt.
- Löschen während laufender Verarbeitung (Race). Der Worker räumt geschriebene Dateien im Fehlerpfad auf (`run.ts`), das ist nur gelesen.
- Aufräumen verwaister Uploads nach 24 Stunden.
- Die Tests wurden nicht um die Befunde erweitert.

## Prozesse und Marker
- Eigene Prozesse aus diesem Lauf sind am Ende beendet, siehe Abschnitt unten.
- Die bestehende Instanz (PID 20975, `pnpm start` im Repo), Playwright-, Vite- und Docker-Prozesse anderer Sitzungen wurden nicht angefasst.
- Kein Marker gesetzt: Es war kein Review- oder Nachprüfungsauftrag. `bash ~/.claude/scripts/team-mark.sh code fail` bleibt der Entscheidung des Auftraggebers überlassen.
