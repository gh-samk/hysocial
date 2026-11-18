# HySocial

[Deutsch](#deutsch) · [English](#english)

## Deutsch

Social-Media-Plattform ohne Algorithmen, Follower, Likes und Kommentare. Selbst gehostet, in Europa. Eine Instanz gehört einer Person.

Status: in Entwicklung (0.x, M1 Kern im Bau). Lizenz: [AGPL-3.0](LICENSE).

### Schnellstart

Voraussetzung: Docker mit Compose.

```sh
cp .env.example .env     # Werte eintragen, Secrets: openssl rand -hex 32
docker compose up -d
```

Caddy holt für die Domain aus `APP_URL` automatisch ein HTTPS-Zertifikat (Ports 80/443 müssen erreichbar sein). Danach `GET /api/health` → `{"status":"ok"}` und die Einrichtung unter `/setup?token=<SETUP_TOKEN>`. Lokal testen: `APP_URL=http://localhost` und `COOKIE_SECURE=false`.

Entwicklung: Node 22, pnpm. `pnpm install`, dann `pnpm dev:api` und `pnpm dev:web`; Prüfungen: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

### Konfiguration

Alles über Umgebungsvariablen, siehe [`.env.example`](.env.example). Pflicht: `APP_URL`, `SETUP_TOKEN`, `METRICS_TOKEN`, `SESSION_SECRET`, `CONFIG_KEY` (je mindestens 16 Zeichen). Optional: `COOKIE_SECURE`, `DATA_DIR`, `DEFAULT_LOCALE` (`de` oder `en`, Standard `de`), `SMTP_*` (Passwort-Reset per Mail nur mit SMTP). Fehlende Pflichtwerte brechen den Start mit einer klaren Meldung ab.

Alle Daten (SQLite, Medien) liegen unter `/data` (Volume `data`). Dieses Volume sichern, nie löschen.

### Medien und Speicher

Uploads laufen fortsetzbar (tus) über `/api/uploads`; der Worker (eigener Compose-Dienst, gleiches Image) erzeugt Vorschauen und Web-Formate mit ffmpeg und sharp. Dateien liefert nur die API nach Rechteprüfung aus, Caddy bleibt reiner Proxy.

| Variable                                                     | Standard            | Bedeutung                                                                    |
| ------------------------------------------------------------ | ------------------- | ---------------------------------------------------------------------------- |
| `MAX_UPLOAD_MB`                                              | `4096`              | Größtes Upload in MB (1 bis 102400), auch das Caddy-Limit für `/api/uploads` |
| `STORAGE_DRIVER`                                             | `local`             | `local` oder `s3`                                                            |
| `MEDIA_DIR`                                                  | `${DATA_DIR}/media` | Zielordner bei `local`; darf ein Storagebox-Mount sein                       |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | leer                | Pflicht bei `s3`; `S3_REGION` Standard `us-east-1`                           |

Die SQLite-Datei in `DATA_DIR` muss auf lokalem Disk bleiben, nie auf einem Netzwerk-Mount. Originale bleiben dauerhaft erhalten (Speicher gegen Qualität), sind aber nur für den Besitzer abrufbar (sie enthalten Metadaten wie GPS); Löschen entfernt alles. Bei S3 leitet die API nach der Rechteprüfung auf eine 60 Sekunden gültige Presigned-URL weiter.

### Teilen und Abonnieren

- **Feeds** (nur öffentliche Beiträge, die neuesten 50): alle Beiträge `/feed.xml`, je Typ `/feed/images.xml`, `/feed/reels.xml`, `/feed/videos.xml`, `/feed/podcasts.xml`, je öffentlicher Sammlung `/feed/c-<id>.xml`. Die Adressen stehen in der Verwaltung unter „Teilen“ und im Kopf der Seiten (Autodiscovery).
- **Podcast-App**: `/feed/podcasts.xml` in der App als Feed-Adresse eintragen. Für Verzeichnisse wie Apple Podcasts braucht die Instanz unter „Teilen“ Name, Beschreibung und ein öffentliches Cover mit mindestens 1400 Pixel.
- **Einbetten**: Auf jeder öffentlichen Beitragsseite und bei „Nur mit Link“ zeigt „Teilen“ einen `<iframe>`-Code (`/embed/<id>`, ohne Autoplay, ohne Cookies).
- **Embed-Richtlinie** (Verwaltung, „Teilen“): _Überall_, _Nur bestimmte Seiten_ (Liste von `https://host`-Ursprüngen, `*.` am Anfang erlaubt) oder _Nirgends_. Sie wird als `frame-ancestors` ausgeliefert. Der Reverse-Proxy darf für `/embed/*` keine eigenen Frame-Header setzen. Beiträge mit Passwort und private Beiträge lassen sich nie einbetten.
- **Suche**: `/search` durchsucht Titel, Beschreibungen und Tags öffentlicher Beiträge (30 Anfragen je Minute und IP). Tags stehen auf der Beitragsseite und führen zu `/tag/<tag>`; Sammlungen unter `/c`.

### Hosting mit saas-instant

[saas-instant](https://github.com/gh-samk/saas-instant) legt Instanzen an und verwaltet sie. Die Datei [`saas-instant.manifest.yaml`](saas-instant.manifest.yaml) beschreibt HySocial dafür: Health `/api/health`, Setup-Status `/api/setup-status`, Kennzahlen `/api/metrics` (Bearer `METRICS_TOKEN`), Einladungslink `/setup?token=…`. `SETUP_TOKEN`, `METRICS_TOKEN` und Secrets setzt die Verwaltung selbst.

## English

A social media platform without algorithms, followers, likes or comments. Self-hosted, in Europe. One instance belongs to one person.

Status: under development (0.x, M1 core in progress). License: [AGPL-3.0](LICENSE).

### Quick start

Requires Docker with Compose.

```sh
cp .env.example .env     # fill in values, secrets: openssl rand -hex 32
docker compose up -d
```

Caddy obtains an HTTPS certificate automatically for the domain in `APP_URL` (ports 80/443 must be reachable). Then `GET /api/health` returns `{"status":"ok"}` and first-time setup is at `/setup?token=<SETUP_TOKEN>`. For a local test use `APP_URL=http://localhost` and `COOKIE_SECURE=false`.

Development: Node 22, pnpm. `pnpm install`, then `pnpm dev:api` and `pnpm dev:web`; checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

### Configuration

Everything is set through environment variables, see [`.env.example`](.env.example). Required: `APP_URL`, `SETUP_TOKEN`, `METRICS_TOKEN`, `SESSION_SECRET`, `CONFIG_KEY` (at least 16 characters each). Optional: `COOKIE_SECURE`, `DATA_DIR`, `DEFAULT_LOCALE` (`de` or `en`, default `de`), `SMTP_*` (password reset by mail only with SMTP). Missing required values stop the start with a clear message.

All data (SQLite, later media) lives under `/data` (volume `data`). Back this volume up and never delete it.

### Media and storage

Uploads are resumable (tus) via `/api/uploads`; the worker (separate Compose service, same image) creates previews and web formats with ffmpeg and sharp. Only the API serves files, after a permission check; Caddy stays a plain proxy.

| Variable                                                     | Default             | Meaning                                                                     |
| ------------------------------------------------------------ | ------------------- | --------------------------------------------------------------------------- |
| `MAX_UPLOAD_MB`                                              | `4096`              | Largest upload in MB (1 to 102400), also the Caddy limit for `/api/uploads` |
| `STORAGE_DRIVER`                                             | `local`             | `local` or `s3`                                                             |
| `MEDIA_DIR`                                                  | `${DATA_DIR}/media` | Target folder for `local`; may be a Storage Box mount                       |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | empty               | Required for `s3`; `S3_REGION` defaults to `us-east-1`                      |

The SQLite file in `DATA_DIR` must stay on a local disk, never on a network mount. Originals are kept permanently (storage over quality) but are only retrievable by the owner (they contain metadata such as GPS); deleting removes everything. With S3 the API redirects to a presigned URL valid for 60 seconds after the permission check.

### Sharing and subscribing

- **Feeds** (public posts only, newest 50): all posts `/feed.xml`, per type `/feed/images.xml`, `/feed/reels.xml`, `/feed/videos.xml`, `/feed/podcasts.xml`, per public collection `/feed/c-<id>.xml`. The addresses are listed in the admin under “Share” and in the page head (autodiscovery).
- **Podcast app**: add `/feed/podcasts.xml` as the feed address. For directories such as Apple Podcasts the instance needs a name, description and a public cover of at least 1400 pixels under “Share”.
- **Embedding**: on every public post page and for “Link only” posts, “Share” shows an `<iframe>` code (`/embed/<id>`, no autoplay, no cookies).
- **Embed policy** (admin, “Share”): _Anywhere_, _Only certain sites_ (list of `https://host` origins, a leading `*.` is allowed) or _Nowhere_. It is served as `frame-ancestors`. The reverse proxy must not set its own frame headers for `/embed/*`. Password-protected and private posts can never be embedded.
- **Search**: `/search` searches titles, descriptions and tags of public posts (30 requests per minute per IP). Tags appear on the post page and lead to `/tag/<tag>`; collections live under `/c`.

### Hosting with saas-instant

[saas-instant](https://github.com/gh-samk/saas-instant) creates and manages instances. [`saas-instant.manifest.yaml`](saas-instant.manifest.yaml) describes HySocial for it: health `/api/health`, setup status `/api/setup-status`, metrics `/api/metrics` (Bearer `METRICS_TOKEN`), invite link `/setup?token=…`. The control plane sets `SETUP_TOKEN`, `METRICS_TOKEN` and the secrets itself.
