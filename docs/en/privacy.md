# Statistics and privacy for operators

This document describes what the software stores so you can check your obligations yourself. It is **not legal advice**.

## Statistics

- The instance counts views (post page) and plays (start of the media file) per post and day. The database holds per row only: post, day (UTC), number of views, number of plays (table `stat_daily`).
- **No** IP address, **no** user agent, **no** visitor ID, **no** hash and no cookie is stored. There are no per-visitor counters.
- Unique visits: the same visitor counts once per post and kind (view, play) within 30 minutes. For this the API derives an ephemeral key from IP and user agent (HMAC with a daily salt) that lives **in memory only**, expires after 30 minutes and never reaches the database, logs or backups. The salt is random per process start and rotates daily (UTC); restarting the API starts the window anew. There are no cookies and no identifier in the browser.
- Tweets have views too (table `note_stat_daily`: tweet, day, count) under the same rules.
- The user agent is evaluated only at the moment of the request (bot filter and ephemeral visitor key). It is not stored or logged.
- Not counted: the owner (signed in), embeds (`/embed/*`), `HEAD` requests, posts that are not public or "link only" (password posts only after unlock), posts that are not ready, and partial file requests (seeking). The numbers are therefore approximations (behind several API instances or after a restart a visitor may count twice); bot detection is a rough heuristic.
- At most 60 count operations per minute are accepted per post, so scripts cannot inflate the numbers arbitrarily.
- Retention: 730 days (24 months, fixed in the code). The API deletes older data at start and the worker daily. Deleting a post removes its counters.
- Turn off: Settings, "Statistics". Counting then stops; existing numbers stay visible.
- Statistics are not part of the export, but they are in database backups.
- Display: admin area, per post the total and the last 30 days, plus the instance's top 5.

## What else is stored

| Data                | Where                      | Contents and duration                                                                                                                                                             |
| ------------------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account             | SQLite                     | Display name, email address, password hash (Argon2id), passkey data, hashes of the recovery codes. Until the instance is deleted.                                                 |
| AI keys             | SQLite                     | Name, level, SHA-256 of the key, last 4 characters, times; activity log only with tool, result, type and size (90 days). See [AI access](mcp.md). |
| Sessions            | SQLite                     | Hash of the session ID, creation and expiry time. No IP, no user agent. 14 days.                                                                                                  |
| Content             | SQLite and storage         | Posts, tags, collections, settings, files. Until deleted.                                                                                                                         |
| Rate-limit counters | SQLite, table `rate_limit` | Only **hashed keys** (HMAC-SHA256 with a key derived from `SESSION_SECRET`, 32 hex characters), plus counter and window start. IP and email addresses are not stored in plain text. |
| Reset requests      | SQLite                     | Hash of the reset token, expires after 30 minutes (only with SMTP).                                                                                                               |

About the rate-limit counters: they are a database table, not just memory. Counting is per key from IP address (sign-in, recovery, passkey requests, password unlock, search, setup) or email address (sign-in, reset), but only the HMAC value is stored; without `SESSION_SECRET` it cannot be reversed to the address. Windows last 15 minutes, for search 1 minute. The worker deletes expired rows every 10 minutes and the API at startup; at the latest one hour after the window start they are gone. Backups may contain rows from that period, but no plain-text addresses.

Only these stay in memory: passkey challenges, export tickets (60 seconds), the cap on concurrent sign-in checks and the per-minute counting limit.

## Cookies and browser storage

- Visitors: no cookies, except `__Host-unlock-<post>` (12 hours, `HttpOnly`) after a successful password unlock of a post. With `COOKIE_SECURE=false` the `__Host-` prefix is missing.
- Owner: session cookie `__Host-session` (14 days, `HttpOnly`, `SameSite=Strict`) after sign-in.
- The embed page never sets a cookie.
- `localStorage` in the visitor's browser: `theme` (light/dark) and `lang` (language), only if they switch. The values never leave the browser.
- `localStorage` in the owner's browser: during an upload the upload client (tus) stores the file name and size plus the upload URL under `tus::…` so an interrupted upload can resume. The entry stays until the upload finishes or is discarded; it never leaves the browser.
- The pages load no external fonts, scripts or trackers (according to the interface source); the footer only links to the source code.

## Logs

- API and web write to stdout (`docker compose logs`). There are no access logs. Errors are logged with error names, not with contents, passwords, tokens or IP addresses.
- The worker logs job IDs, error codes and backup file names with size.
- In the shipped configuration Caddy writes no access logs. If you enable them, IP addresses and URLs end up there, and with the export also the one-time ticket in the address (60 seconds, usable once). The same applies to a proxy or host in front.
- Docker does not limit container logs by default, see [Operations](operations.md#logs).

## Notes for operators (check yourself)

You operate the instance and are usually the controller. Check for yourself what applies to you, in particular:

- **Legal notice and privacy notice:** HySocial generates none. Describe in them what is listed above (counters, session and unlock cookies, rate limit with hashed keys, logs, host, mail delivery).
- **Legal basis and consent:** whether the anonymous counters or the technically necessary cookies need consent depends on country and interpretation. You can turn statistics off.
- **Data processing agreements:** host, S3 provider, Storage Box provider and SMTP service process data for you; check contracts and server locations.
- **Third-party content:** people in images and videos, copyright and usage rights, age information (`explicit`).
- **Data subject rights:** you must handle access, deletion and correction yourself. Deleting posts removes file, variants and counters; backups and exports you have stored remain until you delete them.
- **Security:** protect server access, backups (contain hashes and passkey keys; if they sit with an S3 provider, turn on encryption there), `.env` and export archives (contain all originals, including private ones), and store them encrypted only.
- **Metadata in files:** originals can contain GPS and device data. They are never delivered to third parties. Visitor variants are regenerated without carrying the metadata over (sharp strips it by default, ffmpeg runs with `-map_metadata -1`); this has not yet been checked on real files.
