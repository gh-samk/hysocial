# Speicher

Metadaten liegen in SQLite (`${DATA_DIR}/hysocial.db`), die Dateien im Speicher, den `STORAGE_DRIVER` wählt. Beide Wege bieten dieselben Funktionen; Dateien gibt nur die API nach Rechteprüfung heraus, Caddy bleibt reiner Proxy.

**Die SQLite-Datei muss auf einer lokalen Platte liegen, nie auf einem Netzwerk-Mount** (NFS, SMB, SSHFS, Storagebox). SQLite arbeitet im WAL-Modus; Dateisperren und Shared Memory sind auf Netzwerkdateisystemen nicht verlässlich, das führt zu Sperrfehlern oder beschädigten Daten. Das gilt für das ganze `DATA_DIR`. Auch `tmp/` (Uploads, Verarbeitung, Import) bleibt dort lokal.

## Lokal (Standard)

`STORAGE_DRIVER=local`, Dateien unter `MEDIA_DIR` (Standard `${DATA_DIR}/media`, also im Volume `data`). Der Ordner gehört nicht zum Datenbank-Backup, sichere ihn getrennt ([Backup](backup.md)).

## Storagebox oder anderer Mount nur für Medien

`MEDIA_DIR` darf auf einen eingehängten Netzwerkspeicher zeigen, `DATA_DIR` nicht. Skizze (so nicht auf einem echten System geprüft):

1. Speicher auf dem Host einhängen, z. B. nach `/mnt/storagebox/hysocial`, mit Schreibrechten für UID 1000 (Benutzer `node` im Image).
2. In `compose.yaml` bei `app` und `worker` unter `volumes` ergänzen: `- /mnt/storagebox/hysocial:/media`.
3. In der `.env`: `MEDIA_DIR=/media`.
4. `docker compose up -d`.

Beide Dienste brauchen denselben Mount, denn `app` liefert aus, `worker` schreibt die Varianten. Fehlt der Mount beim Start des Hosts, schreibt der Container ins leere lokale Verzeichnis: Mount vor Docker starten lassen.

## S3

`STORAGE_DRIVER=s3` mit `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` (alle Pflicht), optional `S3_REGION`. Der Zugriff erfolgt im Path-Style (MinIO und die meisten S3-kompatiblen Anbieter). Das Bucket muss existieren und privat bleiben. Nach der Rechteprüfung leitet die API auf eine 60 Sekunden gültige Presigned-URL weiter; die Browser der Besucher müssen den S3-Endpunkt also erreichen können. `tmp/` bleibt trotzdem lokal.

## Originale

Originale bleiben dauerhaft erhalten (Qualität vor Speicher). Sie sind nur für den Besitzer mit aktiver Sitzung abrufbar, nie für Dritte, auch nicht über signierte Links, weil sie Metadaten wie GPS enthalten können. Besucher bekommen nur die Varianten (Web-Format, Vorschauen). Löschen eines Beitrags entfernt Original und Varianten.

## Speicher wechseln

Vorhandene Dateien werden beim Wechsel von `STORAGE_DRIVER` oder `MEDIA_DIR` nicht verschoben. Der unterstützte Weg ist [Export und Import](export-import.md): exportieren, neu konfigurieren, importieren. Der Import legt die Originale im dann konfigurierten Speicher ab und der Worker erzeugt die Varianten neu.
