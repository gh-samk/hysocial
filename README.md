# HySocial

[Deutsch](#deutsch) · [English](#english)

## Deutsch

Social-Media-Plattform ohne Algorithmen, Follower, Likes und Kommentare. Selbst gehostet, in Europa. Eine Instanz gehört einer Person. Bilder, Reels, Videos und Podcasts, mit Feeds, Einbetten, Suche, Export und Backups.

Status: Vorabversion (0.x), noch kein Release, Repo privat. Lizenz: [AGPL-3.0](LICENSE).

### Schnellstart

Voraussetzung: Linux-Server mit Docker und Compose, Ports 80/443, eine Domain.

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

Der Installer legt `.env` mit Zufallsgeheimnissen an, startet Compose und gibt den Setup-Link `/setup?token=...` einmal aus. Von Hand: `cp .env.example .env`, Werte eintragen (Geheimnisse: `openssl rand -hex 32`), `docker compose up -d`. Details: [Schnellstart](docs/de/quickstart.md).

### Dokumentation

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
| Typische Fehler                           | [Fehlersuche](docs/de/troubleshooting.md)       | [Troubleshooting](docs/en/troubleshooting.md) |
| Pakete und Prozesse                       | [Architektur](docs/de/architecture.md)          | [Architecture](docs/en/architecture.md)       |
| pnpm-Befehle, Tests, Konventionen         | [Entwicklung](docs/de/development.md)           | [Development](docs/en/development.md)         |

Weiter: [CONTRIBUTING](CONTRIBUTING.md), [SECURITY](SECURITY.md).

### Status und bekannte Grenzen

Noch **nicht geprüft** (nicht als gesichert lesen):

- Docker-Build und Image mit ffmpeg und sharp auf einer echten Zielmaschine (amd64, arm64) sowie der Start mit `docker compose up` und `install.sh` auf einem frischen Server.
- Die Caddyfile: `caddy validate`, echtes HTTPS, Uploads, Export und Import über Caddy, Header auf `/embed/*`.
- Passkey-Anmeldung mit einem echten Gerät (bisher nur Mocks).
- Die Wiederherstellung aus einem Backup und der Umzug per Export/Import auf einer zweiten echten Instanz.
- Podcast-Feeds mit den Validatoren der Verzeichnisse (z. B. Apple Podcasts, W3C Feed Validator) und in einer echten Podcast-App.
- Die gebündelte Browser-Endprüfung aller Oberflächen und die unabhängige Sicherheitsprüfung vor 1.0.

Bekannte Grenzen:

- Rate-Limit-Zähler liegen in der Datenbank und gelten damit für alle Prozesse. Im Arbeitsspeicher je API-Prozess liegen die Obergrenze gleichzeitiger Anmeldeprüfungen, Passkey-Challenges, Export-Tickets und die Zählgrenze der Statistik. Vorgesehen ist ein API-Prozess; mit mehreren gelten diese Grenzen je Prozess.
- Kein TOTP und keine Zwei-Faktor-Anmeldung: Anmeldung per Passkey oder Passwort, dazu Wiederherstellungscodes. Ohne SMTP gibt es keinen Passwort-Reset per Mail.
- Ein Konto pro Instanz, kein Mehrbenutzerbetrieb, keine Föderation, kein Upload per API-Token, kein HLS.
- Das Backup liegt auf derselben Platte wie die Daten und deckt keine Medien ab; Medien und `.env` sicherst du getrennt.
- Der Export enthält nur Originale, kein Konto, keine Statistik; der Import ist additiv.
- Die API läuft mit `tsx`, `node_modules` samt Entwicklungsabhängigkeiten bleiben im Image.
- Video- und Reel-Beiträge haben keine Untertitelspur (WCAG 1.2.2), die App bietet noch keine Untertitel-Funktion. Betreiber mit gesprochenen Inhalten liefern Untertitel oder ein Transkript im Beitragstext selbst nach.
- Die Statistik ist grob (Bot-Erkennung per Heuristik, Näherungswerte).
- `CONFIG_KEY` ist Pflicht, wird in dieser Version aber nicht verwendet.

### Hosting mit saas-instant

[saas-instant](https://github.com/gh-samk/saas-instant) legt Instanzen an und verwaltet sie. [`saas-instant.manifest.yaml`](saas-instant.manifest.yaml) beschreibt HySocial dafür: Health `/api/health`, Setup-Status `/api/setup-status`, Kennzahlen `/api/metrics` (Bearer `METRICS_TOKEN`), Einladungslink `/setup?token=...`. `SETUP_TOKEN`, `METRICS_TOKEN` und Secrets setzt die Verwaltung selbst.

## English

A social media platform without algorithms, followers, likes or comments. Self-hosted, in Europe. One instance belongs to one person. Images, reels, videos and podcasts, with feeds, embedding, search, export and backups.

Status: pre-release (0.x), no release yet, repo private. License: [AGPL-3.0](LICENSE).

### Quick start

Requires a Linux server with Docker and Compose, ports 80/443 and a domain.

Recommended with the installer and checksum (`<release>` is public only after release):

```sh
for f in install.sh compose.yaml Caddyfile compose.image.yaml env.example SHA256SUMS; do
  curl -fsSLO <release>/$f
done
sha256sum -c SHA256SUMS             # must print "OK" for all five files
less install.sh                     # read it
mkdir docker && mv Caddyfile compose.image.yaml docker/ && mv env.example .env.example
sh install.sh --domain hy.example.org
```

The installer creates `.env` with random secrets, starts Compose and prints the setup link `/setup?token=...` once. By hand: `cp .env.example .env`, fill in values (secrets: `openssl rand -hex 32`), `docker compose up -d`. Details: [Quick start](docs/en/quickstart.md).

### Documentation

See the table above (the English column). Also: [CONTRIBUTING](CONTRIBUTING.md), [SECURITY](SECURITY.md).

### Status and known limits

**Not yet verified** (do not read as assured):

- The Docker build and the image with ffmpeg and sharp on a real target machine (amd64, arm64), and starting with `docker compose up` and `install.sh` on a fresh server.
- The Caddyfile: `caddy validate`, real HTTPS, uploads, export and import through Caddy, headers on `/embed/*`.
- Passkey sign-in with a real device (only mocks so far).
- Restoring from a backup and moving via export/import onto a second real instance.
- Podcast feeds against the directories' validators (e.g. Apple Podcasts, W3C Feed Validator) and in a real podcast app.
- The bundled browser end-to-end check of all interfaces and the independent security review before 1.0.

Known limits:

- Rate-limit counters live in the database and so apply across processes. In memory, per API process, are the cap on concurrent sign-in checks, passkey challenges, export tickets and the statistics counting limit. One API process is intended; with several these limits apply per process.
- No TOTP and no two-factor sign-in: sign-in by passkey or password, plus recovery codes. Without SMTP there is no password reset by mail.
- One account per instance, no multi-user mode, no federation, no upload by API token, no HLS.
- The backup sits on the same disk as the data and does not cover media; back up media and `.env` separately.
- The export contains only originals, no account, no statistics; the import is additive.
- The API runs with `tsx`; `node_modules` including development dependencies stays in the image.
- Video and reel posts have no caption track (WCAG 1.2.2) and the app has no captions feature yet. Operators with spoken content should add captions or a transcript in the post text themselves.
- Statistics are coarse (bot detection by heuristic, approximate numbers).
- `CONFIG_KEY` is required but not used in this version.

### Hosting with saas-instant

[saas-instant](https://github.com/gh-samk/saas-instant) creates and manages instances. [`saas-instant.manifest.yaml`](saas-instant.manifest.yaml) describes HySocial for it: health `/api/health`, setup status `/api/setup-status`, metrics `/api/metrics` (Bearer `METRICS_TOKEN`), invite link `/setup?token=...`. The control plane sets `SETUP_TOKEN`, `METRICS_TOKEN` and the secrets itself.
