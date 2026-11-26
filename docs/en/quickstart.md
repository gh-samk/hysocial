# Overview and quick start

HySocial is a self-hosted platform for images, reels, videos and podcasts without algorithms, followers, likes or comments. One instance belongs to one person. It runs as a Docker Compose stack of three services (`app`, `worker`, `caddy`); data lives in SQLite and on the file system or in S3.

Next: [Operations](operations.md) · [Configuration](configuration.md) · [Storage](storage.md) · [Backup](backup.md) · [Export and import](export-import.md) · [Sharing](sharing.md) · [Statistics and privacy](privacy.md) · [AI access](mcp.md) · [Troubleshooting](troubleshooting.md) · [Architecture](architecture.md) · [Development](development.md)

## Requirements

- A Linux server with Docker and the Compose plugin (`docker compose version` must work).
- Ports 80 and 443 free and reachable from outside.
- A domain pointing at the server. Caddy obtains an HTTPS certificate for it automatically.
- Rule of thumb: 1 vCPU and 1 GB RAM for `app` and `worker` together, plus space for media and backups. Converting videos briefly needs more.

## Installing with the installer

The installer needs no `sudo` and only writes to the current folder. Recommended: download, compare the checksum, read, run. `<release>` is the URL of the release files; it is public only after the repo is released.

```sh
for f in install.sh compose.yaml Caddyfile compose.image.yaml env.example SHA256SUMS; do
  curl -fsSLO <release>/$f
done
sha256sum -c SHA256SUMS             # must print "OK" for all five files
less install.sh                     # read it
mkdir docker && mv Caddyfile compose.image.yaml docker/ && mv env.example .env.example
```

Run it in the folder that contains `compose.yaml` and `docker/` (a repo checkout or the release files):

```sh
sh install.sh --domain hy.example.org
sh install.sh --dry-run --domain hy.example.org   # only shows what would happen
```

Options: `--domain` (or the environment variable `HYSOCIAL_DOMAIN`), `--yes` (no prompts, needs `--domain`), `--dry-run`.

What the installer does:

1. Checks `docker`, `docker compose`, the Docker daemon and ports 80/443 (if `nc` is available).
2. Creates `.env` with mode `0600`: `.env.example` plus `APP_URL`, `COOKIE_SECURE` and four random values (`SETUP_TOKEN`, `METRICS_TOKEN`, `SESSION_SECRET`, `CONFIG_KEY`). An existing `.env` is never modified; if required values are missing it aborts and lists them.
3. Runs `docker compose up -d` and waits up to three minutes for `/api/health`.
4. Prints the setup link `<APP_URL>/setup?token=<SETUP_TOKEN>` while setup is still pending. Later runs do not print it again.

Without a `Dockerfile` in the folder (release files only) the installer uses the prebuilt images via `docker/compose.image.yaml`. The image is published only with the release. Afterwards `up` and `pull` always need both files, see [Operations](operations.md#update-and-rollback).

Only as an extra, at your own risk (runs unverified remote code, skips the checksum): `curl -fsSL <release>/install.sh | sh -s -- --domain hy.example.org`.

**Back up `.env` separately from the server.** Without `SESSION_SECRET` and `CONFIG_KEY` a restore is incomplete, see [Backup](backup.md).

## Installing by hand

```sh
cp .env.example .env     # fill in values, secrets: openssl rand -hex 32
docker compose up -d
```

Required: `APP_URL`, `SETUP_TOKEN`, `METRICS_TOKEN`, `SESSION_SECRET` and `CONFIG_KEY` (at least 16 characters each). All variables: [Configuration](configuration.md). For a local test use `APP_URL=http://localhost` and `COOKIE_SECURE=false`.

Check: `docker compose ps` shows `app` and `worker` as `healthy`, and `curl https://<domain>/api/health` returns `{"status":"ok"}`.

## First steps

1. Open the setup link (`/setup?token=<SETUP_TOKEN>`). The wizard has three steps: account (display name, email), sign-in (passkey, or password with at least 12 characters), recovery codes. Open the link through the address from `APP_URL`; from any other address it is rejected.
2. **Save the recovery codes.** There are ten, each works once, and they are shown only now. Keep them apart from this device.
3. The token works exactly once. After that setup is closed and the link reports "already set up".
4. In the admin area (`/admin`) upload under "Media", choose a visibility (public, link only, password, private) and publish. The worker creates previews and web formats; until then the post shows "Processing".
5. Under "Settings" set instance name, language, theme and statistics, under "Share" the profile and embed policy, and under "Data" check the first backup.

Signing in later: `/login`, with a recovery code `/login/recovery`.

## Thoughts, autoplay and speed

- **Thoughts** ("Gedanken") are plain-text short posts: 1 to 200 characters, at most 6 lines, no images. Visibility: public, link only or private. They appear in the "Thoughts" tab, mixed into the start page and the "All" feed, on their own page `/n/<id>` and in the feed `/feed/notes.xml`. You write them in the admin area through the "+" ("Write a short post").
- **Can be switched off:** Under "Settings", "Feed and thoughts", "Show thoughts" hides the whole area. Tab, pages and feed are then unreachable (404); the texts stay stored and return when you switch it on again.
- **Autoplay:** Videos and reels in the feed start muted as soon as they are in view; sound stays off until a visitor turns it on. The switch "Autoplay videos in the feed, muted" in the same settings turns this off, and a video then starts only after a tap. Visitors with reduced motion or data saver never get autoplay. Podcast episodes never start on their own.
- **Speed:** The podcast player and the videos in the feed offer playback speeds from 0.5 to 2.0 (0.5, 0.75, 1, 1.25, 1.5, 1.75, 2). The choice is not saved.

## Status and known limits

See the section "Status and known limits" in the [README](../../README.en.md#status-and-known-limits).
