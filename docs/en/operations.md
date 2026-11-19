# Operations

## Services

`compose.yaml` defines three services:

| Service  | Image                   | Job                                                                                                                                  |
| -------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `app`    | built from `Dockerfile` | One container, two processes (`docker/start.sh`): API (Hono, port 3001) and web (Astro, port 4321). If one dies, the container ends. |
| `worker` | same image              | Processes media with ffmpeg and sharp, writes the daily database backup, cleans up statistics, writes the heartbeat.                 |
| `caddy`  | `caddy:2.11.8`          | Reverse proxy with automatic HTTPS. Serves no files itself; only the API serves files, after a permission check.                     |

All three use `restart: unless-stopped`. `caddy` waits until `app` is healthy. `app` and `worker` load the same `.env`.

## Ports

Only 80 and 443 (Caddy) are published. Ports 3001 (API) and 4321 (web) stay inside the Compose network. Caddy sends `/api/*` to the API and everything else to Astro. Caddy answers `/api/internal/*` with 404 so the internal counting route is not reachable from outside.

If you put your own reverse proxy in front, note:

- It must pass the `Origin` header unchanged, and `APP_URL` must match the address in the browser exactly (scheme, host, port).
- For `/embed/*` it must not set its own frame headers (`X-Frame-Options`, `Content-Security-Policy`), or it overrides the embed policy.
- Do not buffer or time-limit uploads (`/api/uploads`) and import (`/api/import`). Uploads go in parts of 8 MiB each, so a request size limit must be at least that.
- The client IP for the rate limits comes from the last `X-Forwarded-For` entry, but only if the connection comes from a private address. If another proxy sits in front of Caddy, all visitors look like one IP to Caddy and share the limits: set `trusted_proxies` in Caddy to that proxy and bind the API (port 3001) to 127.0.0.1 where possible.

## Volumes

| Volume         | Contents                                                                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `data`         | `/data`: `hysocial.db` (+ `-wal`, `-shm`), `media/` (with `local`), `tmp/` (uploads, processing, import), `backups/`, `worker.heartbeat`. |
| `caddy_data`   | Certificates and Caddy state. Do not delete, or Caddy requests certificates again (issuers rate-limit this).                              |
| `caddy_config` | Caddy configuration state.                                                                                                                |

Back up `data` and `.env`, see [Backup](backup.md). Never run `docker compose down -v`: it deletes all volumes including your data.

The image runs as user `node` (UID 1000). If you replace the volume with a host folder, it must be writable for that UID.

## Healthchecks

- `app`: the `HEALTHCHECK` in the `Dockerfile` calls `/api/health` (API) and `/` (web); interval 30 s, start period 20 s, 3 retries.
- `worker`: writes `/data/worker.heartbeat` every 10 seconds. The check reports unhealthy if the file is older than 60 seconds.
- `caddy`: no check of its own.

`docker compose ps` shows the state. From outside: `GET /api/health` returns `{"status":"ok"}`, `GET /api/setup-status` tells whether setup is still pending. `GET /api/metrics` (header `Authorization: Bearer <METRICS_TOKEN>`) returns `datenbank`, `aktivePersonen`, `letzterEintragAm`, `letzteAnmeldungAm`, `appVersion` and two more fields that stay `null`.

## Logs

```sh
docker compose logs -f app
docker compose logs -f worker
docker compose logs -f caddy
```

- `app`: startup messages, "Suchindex neu aufgebaut" (search index rebuilt) when the index differed, errors with the error name only (never contents, passwords or tokens).
- `worker`: one line per job with job ID and result or error code, a backup line with file name and size.
- `caddy`: operational messages and certificate handling. The shipped Caddyfile writes no access logs.
- Docker by default does not limit container logs. Set up rotation (`max-size` and `max-file` on the log driver) if the server runs for long.

## Resources

Rule of thumb 1 vCPU and 1 GB RAM for `app` and `worker`. Converting videos (ffmpeg) briefly needs more CPU and RAM. Plan space for: originals (kept permanently), generated variants, `tmp/` (uploads and import sit there briefly; an import needs up to twice the archive size) and the backups. The import checks free space before starting and otherwise refuses with a "space" error.

## Update and rollback

Database migrations run automatically when `app` and `worker` start. They only go forward: an older image cannot work safely with a newer database. A backup before the update is therefore mandatory.

**Update**

1. Trigger a backup and fetch the file: in the admin area under "Data" use "Back up now", or
   `docker compose exec worker ./node_modules/.bin/tsx src/backup-cli.ts`.
   Also secure `.env` and the media, see [Backup](backup.md).
2. Read the release notes (changelog in the repo).
3. Fetch the new version and start it.
   - From a repo checkout: `git pull && docker compose build && docker compose up -d`.
   - With prebuilt images: set `HYSOCIAL_VERSION=<x.y.z>` in `.env` (default `latest`), then
     `docker compose -f compose.yaml -f docker/compose.image.yaml pull`
     `docker compose -f compose.yaml -f docker/compose.image.yaml up -d`.
4. Check: `docker compose ps` (all `healthy`), `/api/health`, open the admin area, `appVersion` in `/api/metrics`.

**Rollback**

1. Stop the services: `docker compose stop app worker`.
2. Set the old version (check out the old state, or put `HYSOCIAL_VERSION` back) and restore the database from the backup taken before the update, see [Backup, restore](backup.md#restore).
3. `docker compose up -d` (or with both files) and check as for the update.

Media uploaded between the backup and the rollback still sit in storage but are no longer in the database. They are not reassigned automatically.
