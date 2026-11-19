# Storage

Metadata lives in SQLite (`${DATA_DIR}/hysocial.db`), files in the storage chosen by `STORAGE_DRIVER`. Both ways offer the same features; only the API serves files, after a permission check, and Caddy stays a plain proxy.

**The SQLite file must stay on a local disk, never on a network mount** (NFS, SMB, SSHFS, Storage Box). SQLite works in WAL mode; file locks and shared memory are not reliable on network file systems, which leads to lock errors or corrupted data. This applies to the whole `DATA_DIR`. `tmp/` (uploads, processing, import) stays local too.

## Local (default)

`STORAGE_DRIVER=local`, files under `MEDIA_DIR` (default `${DATA_DIR}/media`, i.e. inside the `data` volume). The folder is not part of the database backup, back it up separately ([Backup](backup.md)).

## Storage Box or another mount for media only

`MEDIA_DIR` may point to a mounted network storage, `DATA_DIR` may not. Sketch (not checked on a real system):

1. Mount the storage on the host, e.g. at `/mnt/storagebox/hysocial`, writable for UID 1000 (user `node` in the image).
2. In `compose.yaml` add under `volumes` of both `app` and `worker`: `- /mnt/storagebox/hysocial:/media`.
3. In `.env`: `MEDIA_DIR=/media`.
4. `docker compose up -d`.

Both services need the same mount: `app` serves, `worker` writes the variants. If the mount is missing when the host starts, the container writes into an empty local directory: make sure the mount comes up before Docker.

## S3

`STORAGE_DRIVER=s3` with `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` (all required), optionally `S3_REGION`. Access is path-style (MinIO and most S3-compatible providers). The bucket must exist and stay private. After the permission check the API redirects to a presigned URL valid for 60 seconds, so visitors' browsers must be able to reach the S3 endpoint. `tmp/` stays local anyway.

## Originals

Originals are kept permanently (quality over space). Only the owner with an active session can retrieve them, never third parties, not even through signed links, because they may contain metadata such as GPS. Visitors only get the variants (web format, previews). Deleting a post removes original and variants.

## Changing storage

Existing files are not moved when you change `STORAGE_DRIVER` or `MEDIA_DIR`. The supported way is [export and import](export-import.md): export, reconfigure, import. The import puts the originals into the newly configured storage and the worker regenerates the variants.
