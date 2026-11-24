# Backup and restore

**Note:** Backup and restore with the Docker commands below were played through on a Docker Desktop stack (arm64). Still run the procedure once on a test instance before you rely on it in an emergency.

## What needs to be backed up

| What               | Where                                        | How                                                                 |
| ------------------ | -------------------------------------------- | ------------------------------------------------------------------- |
| Database           | `${DATA_DIR}/backups/hysocial-<UTC-time with milliseconds>.db` | automatic by the worker, see below                                  |
| Media              | `MEDIA_DIR` (local) or S3 bucket             | **not** part of the database backup: rsync, snapshot, S3 versioning |
| `.env`             | in the folder with `compose.yaml`            | store apart from the server (contains the secrets)                  |
| Caddy certificates | volume `caddy_data`                          | optional, Caddy obtains them again otherwise                        |

For a move, or as an extra readable copy of the content, there is the [export](export-import.md). It does not replace the database backup: account and credentials are not in it.

## Automatic database backup

- The worker checks at start and then hourly whether the newest backup is older than 23 hours, and creates a new one if so. In practice daily.
- Method: `VACUUM INTO` a `.partial` file, check with `PRAGMA integrity_check`, rename to `hysocial-<UTC-time with milliseconds>.db`, mode `0600`. On failure no half file is left behind.
- Rotation: the newest `BACKUP_KEEP` files stay (default 7). `0` turns automatic backups off. Rotation never touches foreign files in the folder.
- `backups/status.json` records the last run. The admin area shows time, size and count under "Data".
- Manually: the "Back up now" button in the admin area, or `docker compose exec worker ./node_modules/.bin/tsx src/backup-cli.ts`.
- The backup sits in the `data` volume, so on the same disk as the data. It protects against mistakes, **not against disk loss**. Copy the files regularly to other storage. Litestream is an option for continuous replication; it is not built in.
- A backup contains password hashes and passkey keys. There is deliberately no download over the web. Treat the files like a password.

Copy the backup folder to the host:

```sh
docker compose cp worker:/data/backups ./hysocial-backups
```

## Restore

Goal: the same or a new instance at the state of a backup. You need the `.env` of the original instance (`SESSION_SECRET` and `CONFIG_KEY` unchanged) and the media.

1. Stop the services: `docker compose stop app worker`.
2. If the backup is no longer in the volume, copy it in: `docker compose cp ./hysocial-20260101T030000Z.db worker:/data/backups/`. The file then belongs to your host user and is not readable by `node` in the container; step 3 therefore runs as `root` and sets the permissions.
3. Set the current database aside and put the backup in place, in a one-off container that mounts the `data` volume:

   ```sh
   docker compose run --rm --no-deps --user root worker sh -c '
     set -e
     cp /data/backups/hysocial-20260101T030000Z.db /data/restore.tmp
     chown node:node /data/restore.tmp
     chmod 600 /data/restore.tmp
     mkdir -p /data/vorher
     chown node:node /data/vorher
     mv /data/hysocial.db* /data/vorher/ 2>/dev/null || true
     mv /data/restore.tmp /data/hysocial.db'
   ```

   Adjust the file name. The backup is copied first and only then is the running database set aside: if copying fails, the instance stays unchanged. The `-wal` and `-shm` files must go (the pattern `hysocial.db*` covers them), otherwise they do not match the restored database.

4. Optional check: with `sqlite3` on a machine you copied the file to, `sqlite3 <file> "pragma integrity_check"` returns `ok`. This check already ran when the backup was created.
5. Restore the media (local folder or S3) if they are missing. Paths must match those in the database, so the same `MEDIA_DIR` or bucket.
6. Start: `docker compose up -d`. Migrations run at start, so a backup from an older version is brought up to date. The search index is checked at start and rebuilt if it differs.
7. Check: `docker compose ps`, `/api/health`, sign-in, media list, a post with its file, search.

Sessions from the backup stay valid until they expire (14 days). Someone who signed out after the backup may be signed in again. A password change ends all sessions.

## Losing `.env`

Without `SESSION_SECRET` signed file links and password unlocks can no longer be verified; with a new value they work again (old unlocks expire). `CONFIG_KEY` is not used in this version. `SETUP_TOKEN` is meaningless after setup. Generate new values with `openssl rand -hex 32`.
