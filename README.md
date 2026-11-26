# HySocial

[Deutsch](README.md) · [English](README.en.md)

**Social-Media-Plattform ohne Algorithmen, Follower, Likes und Kommentare.**

![Startseite der Demo-Instanz](docs/screenshots/13-desktop-start.png)

## Vision

HySocial ist eine Feed-App für Bilder, Reels (9:16), Videos (16:9), Podcasts und kurze Gedanken, die du selbst hostest, am besten in Europa. Eine Instanz gehört einer Person: ein Konto, keine Follower, keine Likes, keine Kommentare, keine Empfehlungsalgorithmen. Besucher schauen und hören zu, abonnieren per RSS oder betten Beiträge auf ihren Seiten ein. Datenschutz ist Grundlage, nicht Zusatz: Die Statistik zählt nur anonym, wie oft ein Beitrag geöffnet oder abgespielt wird, nie von wem. Deine Daten bleiben in deiner Hand und lassen sich jederzeit exportieren.

**Status:** Vorabversion 0.1.0, Repo privat, noch nicht getaggt; die Feed-App (m4) ist umgesetzt, aber noch nicht freigegeben. Bis zur Freigabe ist `1.0.0` nicht veröffentlicht, und einige Dinge sind noch nicht auf echter Hardware geprüft, siehe [Status und bekannte Grenzen](#status-und-bekannte-grenzen). Lizenz: [AGPL-3.0](LICENSE).

## Funktionen

Die Screenshots stammen aus der [Demo-Instanz](#demo-selbst-starten) „Stille Stunde“; alle Demo-Medien sind KI-generiert. Eine Übersicht aller Bilder steht in [docs/screenshots](docs/screenshots/README.md).

### Feed-App statt Raster

HySocial ist mobil-first gebaut und fühlt sich wie eine App an: eine Tab-Leiste unten (Start, Feed, Gedanken, Mehr), auf dem Desktop als Seitenleiste. Die Startseite ist ein Mosaik der neuesten Beiträge mit Filter-Chips; der Feed zeigt Beiträge einzeln im Vollbild. Keine Likes, keine Kommentare, keine Follower, kein Empfehlungsalgorithmus: Die Reihenfolge ist immer neueste zuerst.

|                                                      |                                                    |                                                          |                                                            |
| ---------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------- |
| ![Mobil: Start](docs/screenshots/01-mobil-start.png) | ![Mobil: Feed](docs/screenshots/02-mobil-feed.png) | ![Mobil: Podcast](docs/screenshots/05-mobil-podcast.png) | ![Mobil: Gedanken](docs/screenshots/06-mobil-gedanken.png) |

Auf größeren Bildschirmen wächst das Layout mit (Tablet 820 Pixel, Desktop 1280 Pixel):

![Desktop: Start](docs/screenshots/13-desktop-start.png)

![Desktop: Feed](docs/screenshots/14-desktop-feed.png)

### Reels, Videos, Bilder und Podcast

Reels stehen immer im Format 9:16, Videos immer in 16:9; abweichende Quellen werden nie beschnitten, sondern mit Rand gezeigt. Jeder Typ hat einen eigenen Feed ([Bilder](docs/screenshots/04-mobil-bilder.png), Reels, Videos). Videos und Reels starten im Feed **stumm von selbst** (Autoplay, in den Einstellungen abschaltbar; bei reduzierter Bewegung oder Datensparmodus nie). Der Ton bleibt aus, bis ein Besucher ihn einschaltet.

Der Podcast hat eine eigene Seite mit Cover und Folgenliste und einem vollen Player: Start, Pause, Stopp, 15 Sekunden zurück, 30 vor und **Tempo 0,5 bis 2,0**. Eine Folge ohne eigenes Cover zeigt das Cover des Podcasts.

![Mobil: Videos](docs/screenshots/03-mobil-videos.png)

### Gedanken (bis 200 Zeichen, abschaltbar)

Gedanken sind Kurzbeiträge aus reinem Text, höchstens 200 Zeichen und 6 Zeilen, öffentlich, nur mit Link oder privat. Sie stehen im Tab „Gedanken“, im Mosaik und im Feed und haben je eine eigene Seite und einen RSS-Feed. In den Einstellungen lässt sich der ganze Bereich abschalten.

|                                                                  |                                                          |
| ---------------------------------------------------------------- | -------------------------------------------------------- |
| ![Mobil: Gedanken-Liste](docs/screenshots/06-mobil-gedanken.png) | ![Mobil: Gedanke](docs/screenshots/07-mobil-gedanke.png) |

### Verwaltung, mobil-first

Die Verwaltung hat eine eigene Leiste (Medien, Sammlungen, „+“, Teilen, Mehr). Das „+“ öffnet ein Sheet: Foto oder Video hochladen, Kurzbeitrag schreiben, Podcast-Folge hinzufügen. Die Medienliste zeigt Kacheln mit Status und Sichtbarkeit.

|                                                                   |                                                        |                                                                          |                                                                            |
| ----------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| ![Mobil: Medienliste](docs/screenshots/15-mobil-admin-medien.png) | ![Mobil: Neu](docs/screenshots/16-mobil-admin-neu.png) | ![Mobil: Gedanke schreiben](docs/screenshots/17-mobil-admin-gedanke.png) | ![Mobil: Einstellungen](docs/screenshots/18-mobil-admin-einstellungen.png) |

![Desktop: Medienliste](docs/screenshots/19-desktop-admin-medien.png)

### Upload mit Fortsetzen und Verarbeitung im Hintergrund

Dateien bis 4 GB (Standard `MAX_UPLOAD_MB`, einstellbar) laden per tus hoch; ein unterbrochener Upload setzt nach einem Neuladen fort. Ein eigener Worker-Prozess erzeugt mit ffmpeg und sharp die Web-Varianten und Vorschauen. Die Medienliste zeigt den Stand als Status.

### Vier Sichtbarkeitsstufen

Jeder Beitrag ist öffentlich, nur per Link erreichbar, mit Passwort geschützt oder privat. Für Fremde antworten private und geschützte Beiträge gleich wie unbekannte Adressen: Die neutrale Seite verrät nicht, ob es den Beitrag gibt.

### Sammlungen

Beiträge aller Typen lassen sich zu Sammlungen mit eigener Reihenfolge bündeln (öffentlich, nur per Link oder privat), jede öffentliche Sammlung hat einen eigenen Feed.

![Mobil: Sammlung](docs/screenshots/10-mobil-sammlung.png)

### Suche und Tags

Die Suche durchsucht Titel, Beschreibungen und Tags öffentlicher Beiträge (SQLite FTS5). Tags führen zu eigenen Seiten.

![Mobil: Suche](docs/screenshots/09-mobil-suche.png)

### Teilen: Link-Vorschau, oEmbed, Einbetten, RSS, Podcast-RSS

Beitragsseiten tragen Open-Graph-Angaben und verweisen auf oEmbed. „Teilen“ zeigt Link, `<iframe>`-Einbettungscode (ohne Autoplay, ohne Cookies) und die passende Feed-Adresse. Feeds gibt es für alle Beiträge, je Typ, für Gedanken und je öffentlicher Sammlung; `/feed/podcasts.xml` ist der Podcast-Feed. Wer einbetten darf, legst du fest: überall, nur bestimmte Seiten oder nirgends.

![Teilen-Einstellungen](docs/screenshots/29-desktop-admin-teilen.png)

### Anonyme Statistik

Gezählt werden nur Aufrufe und Wiedergaben je Beitrag und Tag, ohne IP-Adresse, Kennung oder Browserdaten. Nicht gezählt werden dein eigener Besuch, Einbettungen und bekannte Bots. Man kann die Zählung abschalten. Die Zahlen im Screenshot sind direkt in die Demo-Datenbank geschrieben, keine echten Besuche.

![Verwaltung: Übersicht mit Statistik](docs/screenshots/27-desktop-admin-uebersicht.png)

### Export, Import und Backups

Der Export liefert ein offenes TAR-Archiv mit Originalen und allen Angaben einschließlich der Gedanken (ohne Konto, Statistik und Schlüssel); der Import fügt hinzu und überschreibt nichts. Die Archivversion bleibt 1: Ältere HySocial-Versionen verwerfen die Gedanken beim Import still. Der Worker sichert die Datenbank täglich und behält die letzten 7 Sicherungen. Die Sicherung deckt keine Mediendateien ab, siehe [Backup](docs/de/backup.md).

![Daten: Export, Import, Sicherungen](docs/screenshots/28-desktop-admin-daten.png)

### Farbwelten und Dunkelmodus

Drei Farbwelten für die ganze Instanz (Standard, Warm, Hoher Kontrast), je in Hell und Dunkel; Hell/Dunkel stellt jeder Besucher selbst ein.

|                                                                       |                                                               |                                                                             |                                                            |
| --------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------- |
| ![Farbwelt Standard](docs/screenshots/23-mobil-farbwelt-standard.png) | ![Farbwelt Warm](docs/screenshots/24-mobil-farbwelt-warm.png) | ![Farbwelt Hoher Kontrast](docs/screenshots/25-mobil-farbwelt-kontrast.png) | ![Dunkelmodus](docs/screenshots/21-mobil-dunkel-start.png) |

Dunkel außerdem: [Gedanken](docs/screenshots/22-mobil-dunkel-gedanken.png).

### Barrierefreiheit

Ziel ist WCAG 2.2 AA. Der automatische Lauf `pnpm a11y` (axe) prüfte beim Stand M3 28 Ansichten in 3 Farbwelten, Hell und Dunkel und 3 Breiten: 504 Läufe ohne Verstoß; der Tastaturdurchlauf blieb ohne Verstoß (Stand 2026-11-19, [Bericht](docs/plans/e2e-ergebnis.md)). Für die Oberfläche von m4 liegt noch kein eigener Bericht vor. Automatik findet nur einen Teil der Probleme; dazu gibt es eine [manuelle Checkliste](docs/a11y-checklist.md). Bekannte Lücke: keine Untertitel für Videos (WCAG 1.2.2).

### Deutsch und Englisch

Oberfläche und Feeds in Deutsch und Englisch; Besucher wechseln die Sprache im Kopf der Seite, die Instanz hat eine Standardsprache. Alle Texte stehen in `packages/i18n`.

### Anmeldung

Passkey oder Passwort, dazu Wiederherstellungscodes (jeder gilt einmal). Ein Passwort-Reset per Mail gibt es nur mit SMTP. Kein TOTP und kein zweiter Faktor. Sensible Aktionen verlangen eine erneute Bestätigung.

![Anmeldung](docs/screenshots/26-desktop-login.png)

![Einstellungen: Anmeldemöglichkeiten, Feed und Gedanken, Farbwelt](docs/screenshots/20-desktop-admin-einstellungen.png)

### Sicherheit

Kurzfassung: Origin-Prüfung und CSRF-Token für alle ändernden Anfragen, Sitzungscookie `HttpOnly` und `SameSite=Strict`, Dateien nur über eine Route mit Rechteprüfung, Eingaben mit Zod geprüft, Frame-Schutz für Einbettungen. Eine interne Prüfrunde ([Bericht](docs/plans/sicherheitsrunde-ergebnis.md)) fand keine kritischen Befunde. Eine unabhängige Prüfung durch Dritte hat nicht stattgefunden. Meldeweg, Umfang und Grenzen: [SECURITY.md](SECURITY.md).

## Architektur

Monorepo mit pnpm-Workspaces, TypeScript, Node 22. Drei Prozesse hinter einem Reverse-Proxy (Caddy, holt das HTTPS-Zertifikat):

```
Browser -> Caddy (80/443)
              |-- /api/*        -> API (Hono, :3001)
              '-- alles andere  -> Web (Astro SSR, :4321) -> API (serverseitig)

Worker (eigener Container, gleiches Image) <-> SQLite (WAL) + Speicher (Dateisystem oder S3)
```

| Paket              | Inhalt                                                                                   |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `apps/api`         | Hono: Anmeldung, Medien, Uploads (tus), Datei-Auslieferung, Feeds, oEmbed, Export/Import |
| `apps/web`         | Astro mit React-Inseln: alle Seiten, Verwaltung, Feeds, Embed, Sitemap                   |
| `apps/worker`      | Warteschlange, ffmpeg und sharp, tägliches Backup, Aufräumen                             |
| `packages/config`  | Umgebungsvariablen mit Zod                                                               |
| `packages/db`      | Drizzle-Schema, SQLite, Suchindex, Backup, Statistik                                     |
| `packages/storage` | Speicher-Adapter `local` und `s3`                                                        |
| `packages/archive` | TAR-Writer und -Reader, Manifest des Exports                                             |
| `packages/i18n`    | Sprachdateien `de.json`, `en.json`                                                       |

Mehr: [Architektur](docs/de/architecture.md).

## Schnellstart Betrieb

Voraussetzung: Linux-Server mit Docker und Compose, Ports 80/443, eine Domain. Ausführlich: [Schnellstart](docs/de/quickstart.md).

Empfohlen mit Installer und Prüfsumme (`<release>` ist erst nach der Freigabe öffentlich):

```sh
for f in install.sh compose.yaml Caddyfile compose.image.yaml env.example SHA256SUMS; do
  curl -fsSLO <release>/$f
done
sha256sum -c SHA256SUMS             # muss für alle fünf Dateien "OK" melden
less install.sh                     # lesen
mkdir docker && mv Caddyfile compose.image.yaml docker/ && mv env.example .env.example
sh install.sh --domain hy.example.org
```

Der Installer legt `.env` mit Zufallsgeheimnissen an, startet Compose und gibt den Setup-Link `/setup?token=...` einmal aus. Mit Docker Compose von Hand: `cp .env.example .env`, Werte eintragen (Geheimnisse: `openssl rand -hex 32`), `docker compose up -d`. Alle Variablen: [Konfiguration](docs/de/configuration.md).

## Demo selbst starten

Ohne Docker, direkt aus dem Repo (Node 22, pnpm 11, `pnpm install`):

```sh
pnpm demo:start    # baut bei Bedarf, startet API, Worker, Web und Proxy, legt beim ersten Start die Demo-Daten an
```

Danach läuft die Demo unter <http://localhost:4300> (API 4301, Web 4302; ist ein Port belegt, nimmt das Skript den nächsten freien und zeigt ihn an). Zu sehen: Profil „Stille Stunde“, 7 Bilder, 3 Reels, 2 Videos, 2 Podcast-Folgen (eine ohne eigenes Cover), 10 Gedanken, alle vier Sichtbarkeitsstufen, drei Sammlungen und 30 Tage Beispielstatistik. E-Mail und Passwort stehen nach dem ersten Start in `demo/.data/credentials.txt` (nicht im Git, zufällig erzeugt). Anmelden unter `/login`.

```sh
pnpm demo:stop             # beendet die Prozesse, Daten bleiben
pnpm demo:reset --yes      # löscht demo/.data und startet frisch
pnpm demo:screenshots      # erzeugt docs/screenshots/*.png neu (Demo muss laufen, braucht Google Chrome)
rm -rf demo/.data demo/.run   # Aufräumen (nach demo:stop)
```

Alle Bilder, Videos und Audios in `demo/media/` sind KI-generiert und nur für Demozwecke. Die Demo ist nur für localhost gedacht (`COOKIE_SECURE=false`, kein SMTP). Details: [demo/README.md](demo/README.md).

## Entwicklung

Node 22, pnpm 11.

```sh
pnpm install
pnpm dev:api       # API mit Neustart bei Änderungen
pnpm dev:web       # Astro-Entwicklungsserver
pnpm test          # Vitest, alle Pakete
pnpm typecheck
pnpm lint          # ESLint und prettier --check
pnpm build
pnpm e2e           # Playwright-Szenarien gegen eine Testinstanz (installiertes Google Chrome)
pnpm a11y          # axe-Prüfung und Tastaturdurchlauf gegen eine Testinstanz
```

`pnpm e2e` und `pnpm a11y` brauchen `BASE_URL`, `ADMIN_EMAIL` und `ADMIN_PASSWORD` einer Testinstanz und stellen deren Farbwelt um; nie gegen eine echte Instanz laufen lassen. Umgebung für die lokale Entwicklung, Konventionen und Docker-Build: [Entwicklung](docs/de/development.md).

## Dokumentation

| Thema                                     | Deutsch                                         | English                                       |
| ----------------------------------------- | ----------------------------------------------- | --------------------------------------------- |
| Überblick, Installation, erste Schritte   | [Schnellstart](docs/de/quickstart.md)           | [Quick start](docs/en/quickstart.md)          |
| Dienste, Volumes, Logs, Update, Rollback  | [Betrieb](docs/de/operations.md)                | [Operations](docs/en/operations.md)           |
| Alle Umgebungsvariablen                   | [Konfiguration](docs/de/configuration.md)       | [Configuration](docs/en/configuration.md)     |
| Lokal, Storagebox, S3                     | [Speicher](docs/de/storage.md)                  | [Storage](docs/en/storage.md)                 |
| Datenbank-Backup und Wiederherstellung    | [Backup](docs/de/backup.md)                     | [Backup](docs/en/backup.md)                   |
| Umzug und Archivformat                    | [Export und Import](docs/de/export-import.md)   | [Export and import](docs/en/export-import.md) |
| Feeds, Einbetten, Suche                   | [Teilen](docs/de/sharing.md)                    | [Sharing](docs/en/sharing.md)                 |
| Zähler, Cookies, Logs, Betreiberpflichten | [Statistik und Datenschutz](docs/de/privacy.md) | [Statistics and privacy](docs/en/privacy.md)  |
| KI-Agenten per MCP (Standard aus)         | [KI-Zugang](docs/de/mcp.md)                     | [AI access](docs/en/mcp.md)                   |
| Typische Fehler                           | [Fehlersuche](docs/de/troubleshooting.md)       | [Troubleshooting](docs/en/troubleshooting.md) |
| Pakete und Prozesse                       | [Architektur](docs/de/architecture.md)          | [Architecture](docs/en/architecture.md)       |
| pnpm-Befehle, Tests, Konventionen         | [Entwicklung](docs/de/development.md)           | [Development](docs/en/development.md)         |

Weitere Dateien:

| Datei                                                          | Inhalt                                                                                                                                                                                |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [docs/STATUS.md](docs/STATUS.md)                               | Projektstand und offene Punkte                                                                                                                                                        |
| [docs/screenshots/README.md](docs/screenshots/README.md)       | Liste aller Screenshots                                                                                                                                                               |
| [docs/a11y-checklist.md](docs/a11y-checklist.md)               | manuelle Barrierefreiheits-Prüfung zu `pnpm a11y`                                                                                                                                     |
| [docs/release.md](docs/release.md)                             | Release-Ablauf (release-please)                                                                                                                                                       |
| [docs/design/m4-spec.md](docs/design/m4-spec.md)               | Gestaltung der Feed-App (gilt); ersetzt `design-spec.md` und `m1-spec.md` bis `m3-spec.md` im selben Ordner, dazu `m4-tokens.css` und die Textkataloge `copy.de.json`, `copy.en.json` |
| [docs/plans/](docs/plans/e2e-ergebnis.md)                      | Pläne je Meilenstein und Prüfberichte (E2E, Rauchtests, Sicherheitsrunde)                                                                                                             |
| [demo/README.md](demo/README.md)                               | Demo-Instanz                                                                                                                                                                          |
| [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) | Mitmachen, Sicherheitsmeldungen                                                                                                                                                       |

## Status und bekannte Grenzen

M0 bis M3 sind gebaut, die Endprüfung ist gelaufen (Stand M3 laut [docs/STATUS.md](docs/STATUS.md): Typecheck, Lint und Build grün; Browser-Runde und interne Sicherheitsrunde durch). Die Feed-App (Phase 4, m4) ist umgesetzt, nicht freigegeben und nicht getaggt. Bis `v1.0.0` fehlt, was nur auf echter Hardware geht.

**Noch nicht geprüft** (nicht als gesichert lesen):

- Safari und iOS auf einem echten Gerät: Autoplay, Scrollverhalten und Player der Feed-App sind bisher nur in Chrome geprüft.
- Passkey-Anmeldung mit einem echten Gerät (bisher nur mit virtuellem Authenticator im Browser).
- Docker auf einem Linux-Server mit echter Domain und Let's-Encrypt-Zertifikat. Das Image ist nur als arm64 (Docker Desktop) gebaut und gestartet; amd64 (die CI baut es per QEMU) ist ungeprüft.
- Der Installer im Image-Modus: Das Image wird erst nach der Freigabe veröffentlicht.
- Podcast-Feeds mit den Validatoren der Verzeichnisse (z. B. Apple Podcasts, W3C Feed Validator) und in einer echten Podcast-App.
- S3-Betrieb und Passwort-Reset per SMTP.
- Eine unabhängige Sicherheitsprüfung durch Dritte.

**Bekannte Grenzen:**

- Keine Untertitel-Funktion für Videos und Reels (WCAG 1.2.2). Betreiber mit gesprochenen Inhalten liefern Untertitel oder ein Transkript im Beitragstext nach.
- Kein TOTP und keine Zwei-Faktor-Anmeldung. Ohne SMTP kein Passwort-Reset per Mail. Ein weiches Konto-Limit kann den Passwort-Login nach vielen Fehlversuchen für 15 Minuten sperren; Passkey und Wiederherstellungscode bleiben nutzbar.
- Ein Konto pro Instanz, kein Mehrbenutzerbetrieb, keine Föderation, kein Upload per API-Token, kein HLS.
- Das Backup liegt auf derselben Platte wie die Daten und deckt keine Medien ab; Medien und `.env` sicherst du getrennt.
- Der Export enthält nur Originale, kein Konto, keine Statistik; der Import ist additiv und legt bei doppeltem Einspielen Duplikate an.
- Vorgesehen ist ein API-Prozess: einige Grenzen (gleichzeitige Anmeldeprüfungen, Passkey-Challenges, Export-Tickets, Zählgrenze der Statistik) gelten je Prozess.
- Die Statistik ist grob (Bot-Erkennung per Heuristik, Näherungswerte).
- Das Image ist 1,4 GB groß (Laufzeit mit Entwicklungsabhängigkeiten wegen `tsx`).
- `CONFIG_KEY` ist Pflicht, wird in dieser Version aber nicht verwendet.

## Hosting mit saas-instant

[saas-instant](https://github.com/gh-samk/saas-instant) legt Instanzen an und verwaltet sie. [`saas-instant.manifest.yaml`](saas-instant.manifest.yaml) beschreibt HySocial dafür: Health `/api/health`, Setup-Status `/api/setup-status`, Kennzahlen `/api/metrics` (Bearer `METRICS_TOKEN`), Einladungslink `/setup?token=...`. `SETUP_TOKEN`, `METRICS_TOKEN` und die Geheimnisse setzt die Verwaltung selbst.

## Mitmachen

Issues und Pull Requests sind willkommen; vor größeren Änderungen bitte ein Issue anlegen. Vor jedem Pull Request: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`. Conventional Commits, Tests für neue Logik, UI-Texte nur in den Sprachdateien, Doku zweisprachig. Sicherheitslücken nicht als Issue melden. Details: [CONTRIBUTING](CONTRIBUTING.md), [SECURITY](SECURITY.md).

## Lizenz

[AGPL-3.0](LICENSE).
