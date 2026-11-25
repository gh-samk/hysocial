# Export and import

The export is an open, uncompressed TAR archive with your originals and metadata. It serves moving to another instance and as a readable copy of your content. It does not replace the database backup ([Backup](backup.md)). Both are in the admin area under "Data".

## Export

1. In the admin area under "Data" start the export and confirm again (password; if you have no password you need a session at most 10 minutes old).
2. The instance issues a one-time ticket (valid 60 seconds, bound to your session) and the browser downloads `hysocial-export-<date>.tar` directly. Only one export can run at a time, and 5 tickets per hour.

The file is streamed. Because the manifest at the front holds each file's SHA-256, the instance reads the originals twice (hash first, then send); with large archives that takes a while.

Contents of the archive:

- `manifest.json` (always the first entry): `format: "hysocial-archive"`, `version: 1`, time, app version, all posts (public ID, type, title, description, visibility, publish date, season/episode, explicit, tags, file with path, size, SHA-256 and a MIME hint), collections (with order), short notes (public ID, text, visibility, creation date; manifest only, no file), settings (title, description, language, author, category, explicit, cover, embed policy, theme, statistics on/off, short notes on/off, autoplay) and a list of skipped posts.
- Compatibility: the archive version stays 1. Old archives without short notes still import. An older HySocial version importing this archive silently ignores the short notes.
- `README.txt` (bilingual).
- `media/<public-id>/original.<extension>` per post.

Not included: account and email address, password hashes, passkeys, recovery codes, sessions, `.env` and secrets, statistics, theme, the statistics switch, and the generated variants (they can be derived from the originals). Password-protected posts are exported as `private`; the password is never exported. Posts in the status "Processing" or "Failed" are skipped and noted in the manifest.

The archive can be read with standard tools, for example `tar -tf hysocial-export-<date>.tar` and `tar -xOf hysocial-export-<date>.tar manifest.json`.

## Import

1. On the target instance complete setup (an account must exist).
2. In the admin area under "Data" choose the archive and use "Apply settings" to decide whether the settings in the archive take effect. Then confirm again. The upload shows progress and can be cancelled.
3. The worker checks the files and creates the variants. Until then the posts show "Processing"; public posts appear in search once they are ready.

Rules:

- **Additive.** Existing posts are never overwritten. Importing the same archive twice creates duplicates.
- The public ID (`/p/<id>`) is kept if it is free; otherwise the instance assigns a new one and collections point to it. The report states how many IDs were reassigned.
- All or nothing: on an error or abort everything is rolled back (database unchanged, temporary and placed files removed).
- The reader accepts only what the export produces: fixed paths `media/<id>/original.<ext>`, regular files only, no duplicate names, size and SHA-256 must match the manifest, at most 100,000 entries, manifest at most 16 MB.
- The file type in the archive is only a hint. The worker checks the content and sets posts with different content to "Failed".
- An unknown archive version is rejected (HTTP 422).

Limits: `MAX_IMPORT_MB` (total size, default 20480), `MAX_UPLOAD_MB` (per file). Only one import runs at a time. Free space is checked before the start; during import files briefly exist twice on disk (`tmp/import`, then storage). A reverse proxy of your own must not buffer the body and needs a limit of at least the archive size.

## Moving to a new instance

1. Install and set up the new instance ([Quick start](quickstart.md)).
2. Export on the old instance, import on the new one.
3. Wait until all posts are "ready", spot-check them.
4. Switch the domain. If the domain changes, **passkeys stop working** (they are bound to the domain): sign in with password or recovery code and create new passkeys. The account itself is not transferred; you create it again during setup.
5. Then set again what is not in the archive: password protection of posts, theme, statistics switch. Statistics are not transferred.
