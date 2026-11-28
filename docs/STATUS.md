# Projektstand HySocial

Stand: 2026-11-26 (Phase 5, m5: überarbeitete Gestaltung umgesetzt, nicht freigegeben) · Version im Repo: 0.1.0 (nicht getaggt, bleibt so bis zur Freigabe von Samuel) · Branch `main`

## Phase 5 (m5): überarbeitete Gestaltung

Spezifikation: `docs/design/m5-spec.md` (ersetzt `m4-spec.md`, was dort nicht geändert wird, gilt weiter). Umgesetzt (Backend 29a973f, Oberfläche F1a bis F2b, Tests, Demo und Doku F3):

- Navigation Start, Tweets, Mehr (kein Punkt "Feed" mehr; Start mit Profilkopf, Filterleiste und Reihen je Inhaltsart), Konto-Menü oben rechts nur für die Inhaberin, Besucher mit Anmelde-Symbol, Sprache und Hell/Dunkel unter "Mehr" bzw. in den Einstellungen.
- "Gedanken" heißen "Tweets" (mit Uhrzeit, Tabelle und Fenster in der Verwaltung). Profil (Bild, Kurztext, zwei Links), Inhaltsarten einzeln abschaltbar, eindeutige Besuche (30 Minuten, nur im Arbeitsspeicher), Titelbild für Videos und Reels, Sicherungsziel S3, KI-Zugang per MCP (Standard aus, Entwürfe von KI), Tempo-Schieberegler, Vollbild, Einbetten-Dialog, Statistik nach Medienart.
- Prüfung (2026-11-26, Wegwerf-Instanzen mit eigenem Datenverzeichnis): 1078 Tests, `pnpm e2e` 43 Szenarien grün (3 übersprungen: Passwort-Reset ohne Mail, Einrichtung auf bereits eingerichteter Instanz, ein nicht beschriebenes Szenario), `pnpm a11y` 828 axe-Läufe (47 Routen inklusive Einstellungs-Reiter, 3 Farbwelten, Hell und Dunkel, 3 Breiten) ohne Verstoß, Tastaturdurchlauf 0 Verstöße (20 Hinweise zu Elementen, die per Tab bewusst nicht einzeln erreichbar sind, etwa Reiter mit Pfeiltasten). Dabei behobene Befunde: Zielgröße des Positionsreglers (WCAG 2.5.8), sichtbarer Name im Namen von Konto-Knopf, Navigations-Marke, Tweet-Karte und Medienart-Zeilen (WCAG 2.5.3), Links in Hinweisen ohne Unterstreichung (WCAG 1.4.1), fehlende Beschriftung des Profilbild-Felds.
- Demo und Screenshots (40 Bilder) sind auf den neuen Stand gebracht.

Offen für m5: Abnahme und Freigabe durch Samuel; Safari und iOS auf einem echten Gerät (Autoplay, Vollbild, Scrollen, Player); S3 als Sicherungsziel und Speicher mit einem echten Anbieter (bisher nur Testspeicher); Passkey mit echtem Gerät; Bedienung mit einem Screenreader (bisher nur axe und Tastatur); ein MCP-Client eines echten KI-Programms; Untertitel für Videos fehlen weiter. Nicht getaggt, Version bleibt 0.1.0.

## Phase 4 (m4): Feed-App

Die Oberfläche ist auf eine mobil-erste Feed-App umgebaut (Spezifikation: `docs/design/m4-spec.md`, sie ersetzt `design-spec.md`, `m1-spec.md` bis `m3-spec.md`; deren Verbote Overlay, Wischgesten und Scroll-Snap entfallen). Umgesetzt und committet:

- App-Shell mit Tab-Leiste (Start, Feed, Gedanken, Mehr; auf dem Desktop als Seitenleiste), neue Tokens, Mosaik-Startseite mit Filter-Chips.
- Feed-Engine mit Reels (strikt 9:16), Videos (16:9) und Bildern, Autoplay stumm (schaltbar), Podcast-Seite mit Player und Tempo 0,5 bis 2,0.
- Gedanken (Kurzbeiträge bis 200 Zeichen, abschaltbar): API, Liste, Einzelseite, Composer, Verwaltung, RSS `/feed/notes.xml`. Archivversion bleibt 1, `notes` im Export; ältere HySocial-Versionen verwerfen sie beim Import still.
- Verwaltung mobil-first: Admin-Leiste, "+"-Sheet, Kachel-Medienliste.
- Demo, Screenshots, README und Doku auf den neuen Stand gebracht (Schritt 9).

Offen für m4: Abnahme und Freigabe durch Samuel, Test von Autoplay, `playsinline` und Scrollverhalten in Safari auf einem iPhone (bisher nur Chrome), keine Untertitel. Die Prüfzahlen im Abschnitt "Stand M0 bis M3" gelten für den Stand M3. Nicht getaggt, Version bleibt 0.1.0.

## Stand M0 bis M3

**M0 bis M3 sind gebaut, die Endprüfung (Stand 2026-11-19) ist gelaufen.** Rauchtests M1 bis M3 (HTTP), Browser-Runde
(`pnpm a11y`: 504 axe-Läufe ohne Verstoß, Tastaturlauf ohne Verstoß, `pnpm e2e`: 31 Szenarien grün,
Bericht `docs/plans/e2e-ergebnis.md`) und die Fable-Sicherheitsrunde (`docs/plans/sicherheitsrunde-ergebnis.md`,
kein KRITISCH, drei Warnungen behoben und live nachgeprüft) sind durch. 843 Tests, Typecheck, Lint und
Build grün.

Was noch fehlt, bis `v1.0.0` getaggt werden kann (nur auf echter Hardware/mit Samuel möglich):

1. Passkey-Durchlauf mit echtem Gerät (Server verlangt jetzt `userVerification: required`).
2. Docker auf einem Linux-Server mit echter Domain (Zertifikat von Let's Encrypt) und das amd64-Image. Auf Docker Desktop (arm64, 2026-11-24) geprüft: Image-Build, ffmpeg, sharp, argon2, better-sqlite3, Compose-Stack hinter Caddy (http und https mit interner CA), Upload/Worker, Export/Import, Backup und Wiederherstellung mit den Doku-Befehlen, Installer, `caddy validate`, shellcheck, actionlint. Installer aus den Release-Dateien (Image-Modus) erst nach der Veröffentlichung des Images.
3. Podcast-Feed mit externen Validatoren und einer echten Podcast-App.
4. S3-Betrieb und SMTP-Reset, falls genutzt.
5. Freigabe durch Samuel, Repo öffentlich, Release-PR (`Release-As: 1.0.0`, siehe `docs/release.md`), Tag `v1.0.0`.

Inhalt je Meilenstein: M0 Fundament (Setup, Anmeldung mit Passwort/Passkey/Wiederherstellungscode,
Sitzungen, Re-Auth), M1 Kern (Storage, Upload, Worker, Verwaltung, öffentliche Seiten, Docker/Compose),
M2 Teilen/Abonnieren (Suche, Tags, Sammlungen, Feeds, oEmbed, Embed), M3 Betrieb (Export/Import,
Backups, anonyme Statistik, Kennzahlen, Einstellungsseite mit Themes, 404/500, Installer, Doku DE/EN,
Release-Vorbereitung).

## Upgrade-Hinweis

Das Podcast-Cover wird jetzt direkt hochgeladen (höchstens 2000 px, JPEG). Ein bisher aus einem Bild gewähltes Cover muss einmal neu hochgeladen werden (Verwaltung > Teilen).

## Offene Lücken

- Nur mit Gerät prüfbar: echter Passkey-Durchlauf. Im Browser (headless Chrome, virtueller Authenticator) geprüft: alle Ansichten.
- Keine Untertitel-Funktion für Videos (WCAG 1.2.2), Hinweis in README. Weiches Konto-Limit (50 Fehlversuche von mehreren IPs) kann den Passwort-Login 15 Minuten sperren; Passkey und Wiederherstellungscode bleiben nutzbar.
- Das Image ist nur als arm64 gebaut und gestartet; amd64 (CI baut es per QEMU) und ein Linux-Server mit echter Domain sind ungeprüft. Das Image ist 1,4 GB groß (Laufzeit mit devDependencies, wegen `tsx`).
- Podcast-Feed noch nicht mit externen Validatoren geprüft.
- Rate-Limit-Zähler liegen in der Datenbank (nur gehashte Schlüssel, Bereinigung durch Worker und API-Start); nur der Parallelitätsdeckel für Anmeldeprüfungen, Export-Tickets, Passkey-Challenges und die Zählgrenze je Minute liegen im Prozessspeicher (ein API-Prozess).
- Die 404-Seite eines Beitrags (`/p/<id>`) ist bewusst nicht dieselbe Vorlage wie `/gibt-es-nicht`: sie zeigt dieselbe neutrale Seite mit Passwortfeld für unbekannte, private und passwortgeschützte Beiträge (kein Existenzorakel).
- `CONFIG_KEY` ist Pflicht, wird aber im Code nicht verwendet (nur Längenprüfung).
- Das Image wird erst nach der Freigabe veröffentlicht (Job `release-image` ist auskommentiert); der Installer im Image-Modus ist ohne veröffentlichtes Image nicht prüfbar.

## Aufgaben für Samuel (nicht Code)

- Zugangsdaten aus der alten `.env` des PHP-Projekts rotieren (DB, `SMTP_ENCRYPTION_KEY`).
- Namen und Branding der Plattform festlegen (offen).
- Passkey-Test mit Gerät.
- Nach der Endprüfung freigeben und das Repo öffentlich stellen.

## Festgelegte Entscheidungen

Siehe Plan: `~/.claude/plans/ich-m-chte-meine-hysocial-replicated-fiddle.md` und
`docs/plans/M0-fundament.md`. Kurzfassung: eine Instanz = ein Nutzer, TypeScript-Neuschreibung,
Hono + Astro + React-Inseln, SQLite + Storage-Adapter, AGPL-3.0, SemVer + Conventional Commits,
release-please, v1.0.0 nach M3, Betrieb über saas-instant (Instanz-Vertrag).

## Arbeitsweise

- Programmieren mit Skill `ponytail`, Oberfläche mit `ui-ux-pro-max`.
- Hauptsession ist Orchestrator und schreibt keinen Produktivcode. Ablauf:
  `team-programmierer`/`team-designer` → `team-tester`/`team-design-tester` →
  `team-sicherheitspruefer` → FIX → Nachprüfung.
- Tester nacheinander laufen lassen und währenddessen keinen Code ändern oder bauen.
  Test-Server (Ports 4321, 8080, 3001) hinterher beenden. `pnpm start` des Nutzers in
  `apps/api` nicht anfassen.
- Commits: Conventional Commits.

## KI-Zugang (MCP)

Implementiert (Migration 0009, `apps/api/src/mcp/`), Standard aus, siehe `docs/de/mcp.md`. Die Web-Oberfläche (Reiter KI-Zugang, Entwurfsfilter, Dashboard-Karte) ist mit m5 umgesetzt.
