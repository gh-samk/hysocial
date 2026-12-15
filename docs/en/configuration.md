# Configuration

Everything is set through environment variables from `.env` (template: [`.env.example`](../../.env.example)). `app` and `worker` read the same file. Empty values count as unset. If the configuration is invalid the process exits at start and names all faulty variables, never their values. The table source is `packages/config/src/env.ts`.

## Required

| Variable         | Default | Effect                                                                                                                                                                                |
| ---------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_URL`        | -       | Public address (`https://hy.example.org`). Determines the Caddy site and with it HTTPS, the allowed origin (`Origin`) for changes, the passkey domain, links in mails and embed URLs. |
| `SETUP_TOKEN`    | -       | One-time token for `/setup?token=...`. At least 16 characters. Consumed by setup.                                                                                                     |
| `METRICS_TOKEN`  | -       | Bearer token for `GET /api/metrics`. At least 16 characters.                                                                                                                          |
| `SESSION_SECRET` | -       | At least 16 characters. Signs CSRF tokens, file links, password unlocks and the internal counting call. Changing it invalidates these. Keep the same value when restoring.            |
| `CONFIG_KEY`     | -       | At least 16 characters. Encrypts the S3 secret of the backup target and the organisation's IBAN (AES-256-GCM). Set it, back it up and do not change it, or the secret and the IBAN have to be entered again.                   |

## General

| Variable         | Default      | Effect                                                                                                                             |
| ---------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`       | `production` | `development`, `production` or `test`.                                                                                             |
| `DATA_DIR`       | `/data`      | Data directory with the SQLite file, `tmp/`, `backups/`. Fixed to `/data` (volume) under Compose. Never put it on a network mount. |
| `DEFAULT_LOCALE` | `de`         | `de` or `en`. Fallback UI language when neither the visitor's choice nor the browser language matches.                             |
| `PORT`           | `3001`       | API port inside the container. Caddy expects 3001; change it only together with the Caddyfile.                                     |
| `COOKIE_SECURE`  | `true`       | `true` or `false`. `false` only for `http://` (local test). With `true` the session cookie is named `__Host-session`.              |

## Email (optional)

Without SMTP there is no password reset by mail (recovery codes still work). The pairs must be complete, otherwise the start aborts.

| Variable                 | Default | Effect                                                                                              |
| ------------------------ | ------- | --------------------------------------------------------------------------------------------------- |
| `SMTP_HOST`, `SMTP_FROM` | empty   | Mail server and sender. Set only together.                                                          |
| `SMTP_PORT`              | `587`   | Port (1 to 65535). `465` uses implicit TLS, otherwise STARTTLS is enforced; there is no plain text. |
| `SMTP_USER`, `SMTP_PASS` | empty   | Credentials. Set only together.                                                                     |

## Media and storage

| Variable                                                     | Default             | Effect                                                                                                              |
| ------------------------------------------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `MAX_UPLOAD_MB`                                              | `4096`              | Largest file in MiB (1 to 102400). Applies in the API, as the Caddy limit for `/api/uploads` and per file on import. |
| `STORAGE_DRIVER`                                             | `local`             | `local` or `s3`.                                                                                                    |
| `MEDIA_DIR`                                                  | `${DATA_DIR}/media` | Target folder for `local`. May be a Storage Box mount, see [Storage](storage.md).                                   |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | empty               | Required with `s3` (otherwise the start aborts). `S3_ENDPOINT` is an `http(s)` URL, path-style access.              |
| `S3_REGION`                                                  | `us-east-1`         | Region for the signature.                                                                                           |

## Operation

| Variable        | Default | Effect                                                                                              |
| --------------- | ------- | --------------------------------------------------------------------------------------------------- |
| `MAX_IMPORT_MB` | `20480` | Largest import archive in MiB (1 to 1048576). Also the Caddy limit for `/api/import`. |
| `BACKUP_KEEP`   | `7`     | Number of database backups kept (0 to 365). `0` turns off automatic backups and "Back up now".      |
| `BACKUP_S3_ALLOW_PRIVATE` | `false` | Allows endpoints in private networks (e.g. MinIO on the Docker network) for the S3 backup target. |

## Organisation data (optional)

Only under [saas-instant](organisation.md) (instance contract 2). Set all three variables or none; with only some set the app still starts, switches the sync off and logs a loud warning. Without them HySocial runs on its own and the organisation data stays local.

| Variable                   | Default | Effect                                                                                                  |
| -------------------------- | ------- | ------------------------------------------------------------------------------------------------------- |
| `ORGANISATION_TOKEN`       | empty   | Bearer token the management uses to call `GET`/`PUT /api/organisation`. At least 32 characters.         |
| `ORGANISATION_SIGNING_KEY` | empty   | Key HySocial signs its change notice with. At least 32 characters.                                      |
| `ORGANISATION_NOTIFY_URL`  | empty   | `http(s)` address of the change notice; the last path segment is the instance identifier.               |

## Not in `env.ts`

| Variable           | Effect                                                                                                                                                   |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HYSOCIAL_VERSION` | Only with `docker/compose.image.yaml`: image version, default `latest`.                                                                                  |
| `HYSOCIAL_DOMAIN`  | Installer only: domain when `--domain` is missing.                                                                                                       |
| `API_URL`          | API address for the web process. Default `http://127.0.0.1:3001`; do not change inside the container. For development see [Development](development.md). |

`MAX_UPLOAD_MB` and `MAX_IMPORT_MB` reach Caddy through `compose.yaml`. After a change run `docker compose up -d` so `caddy` receives the new values.
