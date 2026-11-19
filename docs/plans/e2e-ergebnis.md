# Ergebnis der E2E-Browser-Runde (Endprüfung)

Stand: Commit 6ad4a81 plus Änderungen nur in `e2e/` und `docs/a11y-checklist.md` (nicht committet). Datum: 2026-11-19.
Testinstanz: frisch gebautes `pnpm build`, API, Worker, Web und ein Node-Proxy als Caddy-Ersatz (`APP_URL`, `X-Forwarded-For`),
leeres Datenverzeichnis, Playwright Chromium 156 (headless-shell 1248, war bereits installiert, nichts nachgeladen), ein Browserprozess,
headless. Zugangsdaten und Setup-Token wurden für den Lauf erzeugt und stehen nirgends im Repo oder in diesem Bericht.
Anwendungscode (`apps/`, `packages/`) wurde nicht verändert.

## Kurzfassung

- `pnpm a11y` (axe WCAG 2.2 AA): 28 Ansichten × 3 Farbwelten × Hell/Dunkel × 375/768/1280 px = **504 Läufe, 0 Verstöße**. Selbstprüfung ok.
- Tastaturdurchlauf: **0 Verstöße, 0 Hinweise** (nach Korrektur des Skripts, siehe B).
- `pnpm e2e`: 34 Szenarien, **31 grün, 3 übersprungen** (Passwort-Reset ohne Mail, M1/M2-Befunde ohne Beschreibung, Setup auf bereits eingerichteter Instanz).
- Keine kritischen App-Befunde. Zwei Warnungen zur Statistik, drei Hinweise.

## A) App-Befunde

### WARNUNG 1: Wiedergaben werden auch für Bots, curl und Anfragen ohne User-Agent gezählt

- Ansicht: Statistik (`/admin`, `/admin/media/<id>`), Datei-Auslieferung `/api/files/<publicId>/web`.
- Reproduktion (Instanz mit einem öffentlichen Video, Wiedergaben vorher 0):
  `curl -A "Googlebot/2.1" .../api/files/<id>/web`, `curl -A "curl/8.4" ...` und ein Abruf ohne User-Agent.
  Danach stehen die Wiedergaben dieses Beitrags bei **3** (SQLite `stat_daily.plays`).
- Erwartung: Die Oberfläche verspricht "Nicht gezählt werden dein eigener Besuch, eingebettete Beiträge und bekannte Bots." (`stats.notCounted`). Aufrufe (`views`) halten das ein (`isBot` in `/internal/hit`), Wiedergaben nicht.
- Vermutete Ursache: `countPlay` in `apps/api/src/media/files.ts` übergibt keinen User-Agent an `shouldCount`; die Bot-Prüfung (`isBot`, `apps/api/src/ops/domain.ts`) liegt nur im Pfad `/internal/hit/:publicId` in `apps/api/src/stats.ts`.
- Beleg: Abfrage der Datenbank im Lauf (Scratchpad `/private/tmp/claude-501/-Users-lichtsignale-Documents-Programmiertes-HySocial/926adbad-261d-46ce-86db-0d8ca5f73fb1/scratchpad/e2e-run/data/hysocial.db`, Tabelle `stat_daily`).

### WARNUNG 2: Instanz-Übersicht zeigt Bildaufrufe als "Wiedergaben"

- Ansicht: `/admin` (Statistik, Umfang Instanz).
- Reproduktion: Beiträge vom Typ Bild als Besucher mehrfach öffnen. Pro Bildseite zählt auch die Datei `display` als Wiedergabe (`PLAY_VARIANTS = ["web", "display"]`, `apps/api/src/ops/domain.ts`, Zeile 26).
- Beleg: Nach dem Lauf Aufrufe 134, Wiedergaben 132 in der Übersicht, obwohl höchstens eine Datei wirklich abgespielt wurde. Je Typ: Bilder views 102 / plays 131, Reels plays 1, Videos und Podcasts plays 0. Einzelner Bildbeitrag: views 54, plays 54. Screenshot: `/private/tmp/claude-501/-Users-lichtsignale-Documents-Programmiertes-HySocial/926adbad-261d-46ce-86db-0d8ca5f73fb1/scratchpad/e2e-run/shots/admin-768.png`.
- Die Statistik je Bild blendet Wiedergaben aus (`withPlays` in `StatsPanel.tsx`), die Instanzsumme und die Diagramm "Wiedergaben pro Tag" nicht: Die Zahl ist irreführend und verdoppelt die Bildaufrufe.
- Vermutete Ursache: `display` steht in `PLAY_VARIANTS`; für Bilder sollte nur `views` zählen (oder `display` raus und nur `web` für Video, Reel, Podcast).

### HINWEIS 3: aria-label auf einem Span ohne Rolle (Dauer in den Rastern)

- Ansicht: `/`, `/reels`, `/videos`, `/podcasts`, `/tag/...`, Sammlungen (Karten mit Dauer).
- Beleg: axe "zu prüfen", Regel `aria-prohibited-attr`, Ziel `.media-meta[aria-label="Dauer 0:03"]` (in jedem Lauf der betroffenen Ansichten, 1 Stelle je Lauf).
- Ursache: `apps/web/src/components/MediaGrid.tsx` Zeile 78: `<span class="media-meta" aria-label=...>`. Auf einem generischen Element ignorieren Screenreader das Label, die Dauer wird dann nicht oder ohne "Dauer" vorgelesen. Besser sichtbarer Text oder verstecktes `visually-hidden`-Präfix.

### HINWEIS 4: Beitragsseiten für Video und Reel ohne Untertitelspur

- Ansicht: `/p/<id>` (Video, Reel). axe "zu prüfen": `video-caption` (WCAG 1.2.2). Die App kennt keine Untertitel; manuell bewerten, ob das für Sprachinhalte ein Mangel ist.

### HINWEIS 5: Admin-Sammlungsliste rendert alle Einträge ohne Seitenwechsel

- Ansicht: `/admin/collections`. Mit 148 Sammlungen (entstanden durch wiederholtes additives Importieren, jeder Import legt alle Sammlungen erneut an) hatte die Seite über 340 Tabstopps. Nur bei sehr vielen Sammlungen relevant, im Einzelbetrieb unkritisch. Datenmenge des Tests, nicht der Normalfall.
- Nebenbefund: Ein Import dupliziert auch Sammlungen. Die Oberfläche warnt nur für Beiträge ("Steht ein Beitrag schon hier, entsteht ein zweiter", `import.noteAdditive`). Der Text sollte Sammlungen nennen.

### Geprüft, ohne Befund

Passwortseite (neutrale Seite, falsches Passwort, Entsperren), Teilen-Dialog (Fokus, Esc, Fokus zurück, kein Einbettungscode bei Einbettung aus), Reel-Vollbild (Pfeiltasten, Rand-Meldungen, Escape, Fokus zurück, kein Autoplay, kein Loop, nach dem Ende kein automatisches Weiter), Player (Autoplay und Loop aus), Mehr laden, Einbettung auf fremdem Ursprung (any, list, off; keine Cookies, keine Drittanfragen, kein `/api/internal/hit`, kein Autoplay), Dateipfad je Sichtbarkeitsstufe (Signatur, Range, original nie), Statistik mit echten Aufrufen (views=3, plays=1, Teilabruf ab Byte 1000 zählt nicht), Re-Auth-Dialog (leer, falsch, Esc, Fokus zurück), Theme-Wechsel (3 Farbwelten × Hell/Dunkel/System × 3 Breiten × 4 Seiten: kein Überlauf, Attribut vor dem ersten Paint gesetzt, kein Flackern), Export im Browser, Import (defekt: Fehlerliste; gültig: Prüfbericht, Re-Auth, Ergebnis), Statistik-Tabellenalternative (Summe der Tabelle = Summe der Kennzahl), Backup "Jetzt sichern", Upload mit Pause, Reload, Fortsetzen (zweiter Abruf setzt bei 8 MiB fort) und mit Abbrechen samt Rückfrage, Wiederherstellungscode (einmalig), Passkey anlegen, anmelden, entfernen, letzte Anmeldemöglichkeit bleibt (409), Rückfall auf Passwort, 404-Seiten, Überschrift bei 768 px, Kopfzeile bei 1024 px, nummeriertes Sammlungs-Raster, `data-focus-first`. Konsolenfehler und fehlgeschlagene Anfragen: keine auf allen 28 Ansichten (außer den erwarteten 404).

Beobachtung ohne Wertung: Auf Suche und 404-Seite setzt `data-focus-first` den Fokus beim Laden auf die Überschrift; der Skip-Link ist dort nur per Umschalt+Tab der erste Stopp. Beabsichtigtes Muster, hier nur vermerkt.

## B) Anpassungen am Gerüst (nur `e2e/`, `docs/a11y-checklist.md`)

Das Gerüst war aus dem Code abgeleitet. Folgende Annahmen stimmten nicht und wurden korrigiert:

| Datei | Änderung | Grund |
|---|---|---|
| `e2e/lib.mjs` | `t(key, params)` ersetzt `{name}`-Platzhalter; neues `label(key)` (Muster mit " (Pflichtfeld)"); `sendJson`; Quellen `postReel`, `postVideo`, `postPodcast` | Pflichtfelder heißen "Passwort (Pflichtfeld)", `exact` traf nie; Platzhalter-Texte fehlten |
| `e2e/a11y.mjs`, `routes.json` | Schleife über `standard`, `warm`, `kontrast` (setzt `theme` per PATCH, stellt auf `standard` zurück); neue Ansichten Reel/Video/Podcast-Beitrag und `/tag/seed` | Die Checkliste verlangt alle drei Farbwelten, der Lauf prüfte nur die Voreinstellung |
| `e2e/keyboard.mjs` | Fokusring auch am Behälter (`:focus-within`); auf Seiten mit `data-focus-first` per Umschalt+Tab zum Skip-Link; Neuladen per `goto` statt `reload` (der Hash `#main` verschob den Tab-Start); Hauptbereich ohne Bedienelemente ist kein Verstoß; modaler Dialog: Fokus auf der Browseroberfläche (`body`) zählt nicht als Austritt, auf Auslösen des Re-Auth-Dialogs (Server-Antwort) wird gewartet; native Video-/Audio-Steuerleiste hat mehrere Tab-Stopps in einem Element; geschlossene Menüs (`visibility:hidden`) zählen nicht als unerreichbar | 16 Verstöße und 33 Hinweise im ersten Lauf waren alle Fehlalarme des Skripts (Tag-Eingabe mit Ring am Behälter, Dialog-Austritt zur Browseroberfläche, Fokus bei 404/Suche, Steuerleiste, Mobilmenü) |
| `e2e/playwright.config.ts` | `actionTimeout` 15 s, `expect`-Timeout 10 s | Ein falscher Selektor wartete bisher 90 s |
| `e2e/specs/helpers.ts` | neu: `axeSerious`, `setSite`, `fixture`, `uploadMedia` (tus über die API), `ensurePublic`, `countMedia` (24er-Seiten ablaufen); `foreignHost` liefert `http://localhost:<port>` | `embedOrigins` erlaubt http nur für `localhost`; `/api/media` liefert nur 24 je Seite |
| `e2e/specs/flow.spec.ts` | Setup-Radiobutton über `input[name=method][value=password]`; Passwortseite erwartet **404** (neutrale Seite) statt 200, plus UI-Entsperren; `countMedia` | Die Passkey-Karte enthält "Passwort" in der Beschreibung; Status laut STATUS.md bewusst 404; Zähler brach ab 24 Beiträgen |
| `e2e/specs/smoke-b.spec.ts` | alle `fixme`-Szenarien ausführbar: Einstellungen per Tastatur, Re-Auth, Theme-Matrix, Export, Import, Statistik, Backup, Embed-Netzwerk; Export-Ticket-Limit führt zum Überspringen | siehe Kurzfassung |
| `e2e/specs/end-e2e.spec.ts` | ausführbar: Wiederherstellungscode, Upload mit Pause, Reload, Fortsetzen und Abbruch, Typ-Bereiche und Tags, Mehr laden, Reel-Vollbild, Player, Teilen-Dialog, Einbetten (any/list/off), Dateipfad, Statistik, STATUS-Punkte, Passwortseite, Admin-404. Bleibt `fixme`: M1/M2-Befunde W1, W2, H1 bis H4 (im Repo nirgends einzeln beschrieben); Passwort-Reset (Mail) übersprungen | siehe C |
| `e2e/specs/passkey.spec.ts` | erweitert um Entfernen, 409 beim letzten Zugang, Rückfall auf Passwort; wartet auf den Re-Auth-Dialog (er kommt erst nach einer 403-Antwort); räumt Reste früherer Läufe ab; frisches CSRF-Token nach dem Passkey-Login | Re-Auth beim Löschen von Zugängen steht im **Body** (`currentPassword`), beim Export im Header |
| `e2e/fixtures/` (neu) | `reel.mp4` (10 KB), `pod.mp3` (4 KB) | Testbeiträge für Reel, Video, Podcast ohne ffmpeg im Test |
| `docs/a11y-checklist.md` | Hinweise zu Farbwelten im Lauf, `pnpm e2e`, Export-Ticket-Limit | siehe oben |

Weitere gelernte Eigenheiten, jetzt im Gerüst berücksichtigt: tus erkennt Fortsetzen am Fingerabdruck (Name, Größe, Änderungszeit), die Testdatei muss deshalb eine echte Datei sein, kein Puffer; Playwright nimmt keine Puffer über 50 MB (Import-Archiv geht als Datei); `beforeunload` bei laufendem Upload braucht einen `dialog`-Handler; Export-Tickets sind auf 5 je Stunde begrenzt (ein Gesamtlauf braucht 3).

## C) Nicht ausgeführt

- **Echter Passkey mit Gerät** (Touch ID, Sicherheitsschlüssel, Telefon): nur der virtuelle Authenticator (CDP) lief. Das Gerät von Samuel bleibt offen.
- **Docker, Compose, Image, Installer** und **Caddy** (`caddy validate`, echte Header, TLS): nicht verfügbar. Der Node-Proxy ersetzt nur Weiterleitung und `X-Forwarded-For`; `COOKIE_SECURE=false` (http). Secure-Cookie, HSTS und Caddy-spezifische Sperren (`/api/internal/*`) sind ungeprüft.
- **Podcast-Validatoren** gegen den Feed: nicht Teil des Browser-Anteils.
- **Passwort-Reset über Mail** (`/reset` mit Token): kein SMTP konfiguriert, der Link kommt nur per Mail. Es wurde nur geprüft, dass `/reset` ohne Token lädt.
- **M1/M2-Befunde W1, W2, H1 bis H4**: im Repo nicht beschrieben, Szenario bleibt `fixme`.
- **Instanz-Umzug mit zweiter Instanz** und Wiederherstellung mit Docker.
- **Andere Browser** (Firefox, Safari/WebKit) und **Screenreader** (VoiceOver, NVDA, TalkBack), forced-colors, 200 % und 400 % Zoom, Touch-Zielgrößen auf echten Geräten: die manuelle Checkliste bleibt offen. `axe` findet nur einen Teil.
- Reel-Wiedergabe lief mit Chromium (H.264 spielt hier); Verhalten mit Safari und iOS ungeprüft.
- Die Testdaten waren klein (1-Sekunden-Clips, 1x1-PNG und zwei Seed-Bilder); Großdateien über 40 MB nur beim Upload-Test, nicht beim Export.

## D) Ergebnis der Ansichten (axe, Verstöße serious/critical je Breite 375/768/1280)

Alle Zellen: Verstöße bei 375 / 768 / 1280 px. Gesamtzahl moderate/minor ebenfalls 0.

| Ansicht | standard hell | standard dunkel | warm hell | warm dunkel | kontrast hell | kontrast dunkel | axe "zu prüfen" (Summe aus 18 Läufen) |
|---|---|---|---|---|---|---|---|
| start | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 18 |
| bilder | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| reels | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 18 |
| videos | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 18 |
| podcasts | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 18 |
| beitrag | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| beitrag-reel | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 18 |
| beitrag-video | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 18 |
| beitrag-podcast | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| sammlungen | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| sammlung | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| tag | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| suche | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| suche-treffer | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| embed | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| 404 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| login | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| login-recovery | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| setup-ungueltig | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| admin-uebersicht | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| admin-medien | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| admin-beitrag | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| admin-sammlungen | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| admin-sammlung-neu | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| admin-teilen | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| admin-einstellungen | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| admin-daten | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |
| admin-404 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 | 0 |

Tastaturdurchlauf (375 und 1280 px, alle 28 Ansichten, Skip-Link, Tab-Folge, Fokusring, Dialoge Teilen und Export): 0 Verstöße, 0 Hinweise.

Berichte der Läufe (Scratchpad): `/private/tmp/claude-501/-Users-lichtsignale-Documents-Programmiertes-HySocial/926adbad-261d-46ce-86db-0d8ca5f73fb1/scratchpad/e2e-run/a11y-out/` (JSON und Text; Tastaturberichte `keyboard-*.txt`). Screenshots (375/768/1024): `.../scratchpad/e2e-run/shots/`.

## Reproduktion

```sh
pnpm build
# Testinstanz mit eigenem DATA_DIR, APP_URL und Proxy starten, SETUP_TOKEN setzen
BASE_URL=http://localhost:<proxy-port> ADMIN_EMAIL=… ADMIN_PASSWORD=… SETUP_TOKEN=… pnpm e2e
BASE_URL=… ADMIN_EMAIL=… ADMIN_PASSWORD=… pnpm a11y
```
