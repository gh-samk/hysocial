# Troubleshooting

First: `docker compose ps` (service state) and `docker compose logs --tail 100 app worker caddy`.

## The service does not start or aborts

`docker compose logs app` shows "Ungültige Konfiguration" (invalid configuration) with the faulty variables, never with values. Common causes: a required value is missing or shorter than 16 characters, `APP_URL` is not an `http(s)` URL, SMTP pairs are incomplete, S3 values are missing with `STORAGE_DRIVER=s3`. See [Configuration](configuration.md). The installer never modifies an existing `.env`.

## HTTPS and Caddy

- No certificate: does the domain point at the server, are 80 and 443 open from outside, and does `APP_URL` hold the right `https://` address? `docker compose logs caddy` names the reason.
- Local without HTTPS: `APP_URL=http://localhost` and `COOKIE_SECURE=false`. Open the instance at exactly the host from `APP_URL`: Caddy answers requests for any other host (for example `127.0.0.1` instead of `localhost`) with an empty 200 response. Over `http://` Caddy still sends the HSTS header; browsers ignore it over HTTP.
- Port in use: another web server holds 80 or 443. Stop it, or heed the installer's warning.

## "403 csrf" or changes fail / Origin and APP_URL

The API rejects every changing request (POST, PUT, PATCH, DELETE) with `403 {"error":"csrf"}` if the `Origin` header does not exactly match the origin from `APP_URL`. Causes:

- The page is opened at a different address than `APP_URL` (`www.` vs. none, `http` vs. `https`, another port, IP address instead of domain). Open the instance at exactly that address, or fix `APP_URL` and run `docker compose up -d`.
- A proxy in front removes or alters the `Origin` header.
- Setup reports "Open the page through your instance's address": the same problem.
- A stale CSRF token after signing in again: reload the page.

## Upload aborts or fails

- Uploads go in 8 MiB parts and can be resumed: reopen the page and pick the same file again.
- `413`: the file is larger than `MAX_UPLOAD_MB`. Raise it and run `docker compose up -d` (Caddy gets the value then).
- If it aborts at a certain size or duration: a proxy, CDN or host in front limits request size or runtime. Set the limit there to at least 8 MiB per request, without buffering and without a short timeout.
- Disk full: `df -h` and `docker system df`. Uploads sit in `${DATA_DIR}/tmp/uploads` until processed.
- For import (`413`, `400`, `507`) see [Export and import](export-import.md).

## A post stays on "Processing" or shows "Failed"

- If it hangs: is the worker running? `docker compose ps`, `docker compose logs worker`. Jobs are tried up to three times; the worker releases hanging jobs after 10 minutes.
- "Failed" carries an error code, the worker log has the job line: `unsupported_format` (container or codec not supported), `corrupt` (damaged file or ffmpeg error while reading), `type_mismatch` (content does not match the chosen type, e.g. a video as an image), `not_image` (no readable image), `source_missing` (source file missing in `tmp/uploads`), `internal` (unexpected error, e.g. an ffmpeg timeout; the message is in the worker log), `timeout` (the job hung even after all attempts).
- After fixing, use "Retry" in the admin area as long as the source file still exists; otherwise upload again.
- ffmpeg and ffprobe are part of the image. If you run the worker outside the Compose image, both must be on the `PATH`.

## Worker "unhealthy" (heartbeat)

The worker writes `/data/worker.heartbeat` every 10 seconds; the check fails if the file is older than 60 seconds. Look at `docker compose logs worker`: configuration error (the worker reads the same `.env`), full disk, hanging processing. Restart: `docker compose restart worker`.

## SQLite "database is locked"

- Is `DATA_DIR` on a network mount? That is not allowed, see [Storage](storage.md). Move it to a local disk.
- Is a second stack, a backup tool or an editor accessing the same `hysocial.db`? For analysis copy a backup file, not the running database.
- The software absorbs short locks of up to 5 seconds itself.

## Passkey does not work

- Passkeys are bound to the domain from `APP_URL` (the hostname only). If the domain changes or you open the instance under another hostname, existing passkeys do not work; sign in with password or recovery code and create new ones.
- Passkeys need HTTPS (exception: `localhost`) and a supported browser or a device with a screen lock.
- Errors while creating one in the browser: device, password manager or browser setting. The flow has not yet been checked with a real device, see [Status](../../README.en.md#status-and-known-limits).
- Passkeys require user verification (PIN, fingerprint or face, `userVerification: required`). A device without a screen lock cannot create a passkey. Not yet checked with a real device.
- Too many attempts: the instance briefly blocks after failed attempts (`429`), per IP address (and per IP and account for passwords). The window expires after 15 minutes. Failed attempts from other addresses do not lock you out; passkey and recovery code stay usable regardless of the account counter.

## Forgotten password or access

- **Recovery code:** `/login/recovery` with email and one of the ten codes. Each code works once. Afterwards set a new password or passkey under "Settings" and generate new codes. This works without the old password as long as the code sign-in is at most 10 minutes old; after that these actions ask for the password again. Setting a new password starts a new session; further sensitive actions (for example adding a passkey) then ask for the new password. Export, import and removing credentials still require the password.
- **Reset by mail:** only if `SMTP_*` is set. The link is valid 30 minutes and once. Without SMTP there is no reset feature.
- **Everything lost:** there is no tool that resets credentials via the interface or a command. Keep recovery codes and backups at hand. Editing the database is not intended and not documented.
- A password change (Settings or reset) ends all sessions.

## Setup link invalid

The link works once. If the instance is already set up it shows "already set up". Before setup, the `SETUP_TOKEN` from `.env` must appear exactly in the link (`/setup?token=...`). Under saas-instant the link arrives by email (check spam); `/setup` without a code accepts it pasted in.

## Tweets missing or videos do not start by themselves

- The "Tweets" navigation entry, `/notes`, `/n/<id>` and `/feed/notes.xml` answer 404 while "Tweets" is off in the settings (tab "Content"); this is the default. Only the owner sees "Private" tweets, and "Link only" tweets appear in no list.
- A tweet is rejected above 200 characters (counted as Unicode characters, one emoji counts 1), above 6 lines or with control characters.
- Autoplay is off when "Autoplay videos in the feed, muted" is off or the browser reports reduced motion or data saver. Sound never starts by itself. The behavior on iOS and Safari has not yet been tested on a device.

## There is no "Feed" navigation entry

This is intended: Start is the entry to all posts. "All" shows one row per content type, and every other filter in the filter bar (Images, Reels, Videos, Podcasts, Tweets) is a feed. The addresses `/feed`, `/images`, `/reels` and `/videos` remain as direct links.

## A content type or a tab is missing

Switched-off content types (Settings, tab "Content") are missing from navigation, filter bar, start page, search and "More"; their address shows "... are switched off" with status 404. The owner sees a notice with a link to the settings on the start page. After switching back on, everything returns. A settings tab can be chosen by address: `/admin/settings?tab=look`, `content`, `security` or `ai`.

## AI access: 401 or 404

- **404** from `/mcp`: AI access is off (the default). Switch it on under Settings, tab "AI access". Even with a valid key the address then answers 404.
- **401** (with `WWW-Authenticate: Bearer`): the key is missing, misspelled, expired or revoked; these cases look the same. A key is shown only once; if it is lost, create a new one and revoke the old one.
- **403** `forbidden_origin`: `Origin` or `Host` do not match `APP_URL`. The client must use the address from `APP_URL`.
- **429**: more than 60 calls per minute per key. A tool reports a missing level when the key may only read or create drafts. Details: [AI access](mcp.md).

## Backup target (S3) cannot be saved

Saving works only after a successful "Test connection". "Addresses in the private network are not allowed" means the endpoint points to loopback, a private network or a link-local address; use the provider's public address. Other messages name the reason (server not found, access denied, bucket missing). The secret is never shown again; to change it you enter a new one. A change does not move existing backups, see [Backup](backup.md).

## Cover image is rejected

JPG, PNG and WebP up to 5 MB are allowed, at least 640 pixels wide for videos and 360 for reels. If the aspect ratio differs, the image is cropped in the center (nothing is stretched). The "Cover image" panel exists only for finished videos and reels; "Automatic" restores the image taken from the video. A custom cover image is not overwritten by processing.

## Search finds nothing

The search index is checked at API start and rebuilt if it differs ("Suchindex neu aufgebaut" in the log). Restarting `app` is enough. Only public, ready posts are found.

## Embedding is blocked

Check the embed policy under "Sharing and feeds". If a proxy sets its own frame headers for `/embed/*`, it overrides it. Password-protected and private posts can never be embedded.

## Statistics stay empty

"Statistics" in the settings (tab "Content") must be on. The owner, bots, embeds and non-public posts do not count, nor does a repeat visit by the same visitor within 30 minutes (unique visits), see [Statistics and privacy](privacy.md).
