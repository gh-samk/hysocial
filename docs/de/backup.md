# Backup und Wiederherstellung

**Hinweis:** Backup und Wiederherstellung mit den Docker-Befehlen unten wurden auf einem Docker-Desktop-Stack (arm64) durchgespielt. Prüfe den Ablauf trotzdem einmal auf einer Testinstanz, bevor du dich im Ernstfall darauf verlässt.

## Was gesichert werden muss

| Was               | Wo                                           | Wie                                                                     |
| ----------------- | -------------------------------------------- | ----------------------------------------------------------------------- |
| Datenbank         | `${DATA_DIR}/backups/hysocial-<UTC-Zeit mit Millisekunden>.db` | automatisch durch den Worker, siehe unten                               |
| Medien            | `MEDIA_DIR` (lokal) oder S3-Bucket           | **nicht** Teil des Datenbank-Backups: rsync, Snapshot, S3-Versionierung |
| `.env`            | im Ordner mit `compose.yaml`                 | getrennt vom Server ablegen (enthält die Geheimnisse)                   |
| Caddy-Zertifikate | Volume `caddy_data`                          | optional, Caddy holt sie sonst neu                                      |

Für einen Umzug oder als zusätzliche, lesbare Sicherung der Inhalte gibt es den [Export](export-import.md). Er ersetzt nicht das Datenbank-Backup: Konto und Zugänge sind darin nicht enthalten.

## Automatisches Datenbank-Backup

- Der Worker prüft beim Start und danach stündlich, ob die neueste Sicherung **des eingestellten Ziels** älter als 23 Stunden ist, und legt dann eine neue an. Praktisch also täglich.
- Verfahren: `VACUUM INTO` in eine `.partial`-Datei, Prüfung mit `PRAGMA integrity_check`, Umbenennen in `hysocial-<UTC-Zeit mit Millisekunden>.db`, Rechte `0600`. Bei einem Fehler bleibt keine halbe Datei zurück.
- Rotation: die neuesten `BACKUP_KEEP` Dateien bleiben (Standard 7), je Ort. `0` schaltet die automatischen Backups aus. Fremde Dateien im Ordner bzw. unter dem S3-Präfix fasst die Rotation nicht an.
- `backups/status.json` hält den letzten Lauf fest. Die Verwaltung zeigt unter "Daten" Zeitpunkt, Größe und Anzahl.
- Manuell: Schaltfläche "Jetzt sichern" in der Verwaltung oder `docker compose exec worker ./node_modules/.bin/tsx src/backup-cli.ts`.
- Das Backup liegt im Volume `data`, also auf derselben Platte wie die Daten. Es schützt vor Fehlbedienung, **nicht vor Plattenverlust**. Hole die Dateien regelmäßig auf anderen Speicher. Als Option für laufende Replikation eignet sich Litestream; es ist nicht eingebaut.
- Ein Backup enthält Passwort-Hashes und Passkey-Schlüssel. Der Download in der Verwaltung verlangt wie der Export das Passwort. Behandle die Dateien wie ein Passwort.

## Speicherort: Server oder S3

In der Verwaltung (Daten, Sicherungen, "Speicherort") stellst du ein, ob neue Sicherungen auf dem Server (Standard) oder in einem S3-kompatiblen Speicher landen: Endpunkt, Region, Bucket, Pfad-Präfix (optional), Access Key und Secret.

- Speichern geht nur nach erfolgreichem "Verbindung testen" mit genau diesen Werten (Probeobjekt schreiben, lesen, löschen) und verlangt das Passwort. Fehler werden nur grob benannt: `dns`, `auth`, `bucket`, `forbidden`, `other`; Meldungen des Anbieters werden nie weitergegeben.
- Das Secret wird mit AES-256-GCM verschlüsselt in der Datenbank abgelegt. Der Schlüssel stammt aus `CONFIG_KEY`: **ändere `CONFIG_KEY` nicht**, sonst lässt sich das Secret nicht mehr lesen (dann neu eingeben). Es wird nie angezeigt, nie in Antworten, Logs oder Export ausgegeben. Die Datenbank-Backups enthalten es verschlüsselt.
- Endpunkte: nur `http`/`https`, ohne Zugangsdaten in der Adresse. Adressen in privaten Netzen (Loopback, `10.x`, `192.168.x`, Link-Local, Docker-Netz) werden abgelehnt, auch wenn ein Name dorthin zeigt. Für ein MinIO im eigenen Netz setze `BACKUP_S3_ALLOW_PRIVATE=true` in der `.env`.
- Ein Wechsel des Ziels verschiebt vorhandene Sicherungen nicht. Die Liste zeigt beide Orte; Download und Löschen funktionieren je Ort. Aufbewahrung gilt je Ort. Löschen einer Sicherung und das Zurückstellen des Ziels auf "Server" verlangen wie der Download das Passwort.
- Scheitert eine Sicherung auf S3, steht in `backups/status.json` ein Fehlercode (`s3_dns`, `s3_auth`, `s3_bucket`, `s3_forbidden`, `s3_other`) und der Worker versucht es nach einer Stunde erneut.
- Sicherungen enthalten alle Daten: schalte die Verschlüsselung beim Anbieter ein.

Den Backup-Ordner auf den Host kopieren:

```sh
docker compose cp worker:/data/backups ./hysocial-backups
```

## Wiederherstellen

Ziel: dieselbe oder eine neue Instanz mit dem Stand eines Backups. Du brauchst die `.env` der Original-Instanz (`SESSION_SECRET` und `CONFIG_KEY` unverändert) und die Medien.

1. Dienste anhalten: `docker compose stop app worker`.
2. Liegt das Backup nicht mehr im Volume, kopiere es hinein: `docker compose cp ./hysocial-20260101T030000Z.db worker:/data/backups/`. Die Datei gehört danach deinem Host-Benutzer und ist für `node` im Container nicht lesbar; Schritt 3 läuft deshalb als `root` und stellt die Rechte her.
3. Aktuelle Datenbank beiseitelegen und das Backup einsetzen, in einem Einmal-Container mit dem Volume `data`:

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

   Den Dateinamen anpassen. Das Backup wird zuerst kopiert und erst dann die laufende Datenbank beiseitegelegt: schlägt das Kopieren fehl, bleibt die Instanz unverändert. Die `-wal`- und `-shm`-Dateien müssen weg (das Muster `hysocial.db*` erfasst sie), sonst passen sie nicht zur wiederhergestellten Datenbank.

4. Optional prüfen: Mit `sqlite3` auf einem Rechner, auf den du die Datei kopiert hast, liefert `sqlite3 <datei> "pragma integrity_check"` den Wert `ok`. Beim Anlegen des Backups lief diese Prüfung bereits.
5. Medien zurückspielen (lokaler Ordner oder S3), falls sie fehlen. Die Pfade müssen zu denen in der Datenbank passen, also derselbe `MEDIA_DIR` bzw. dasselbe Bucket.
6. Starten: `docker compose up -d`. Die Migrationen laufen beim Start, ein Backup einer älteren Version wird also hochgezogen. Der Suchindex wird beim Start geprüft und bei Abweichung neu aufgebaut.
7. Prüfen: `docker compose ps`, `/api/health`, Anmeldung, Medienliste, ein Beitrag mit Datei, Suche.

Die Sitzungen aus dem Backup gelten weiter, bis sie ablaufen (14 Tage). Wer sich nach dem Backup abgemeldet hat, kann also wieder angemeldet sein. Ein Passwortwechsel beendet alle Sitzungen.

## Verlust der `.env`

Ohne `SESSION_SECRET` lassen sich signierte Datei-Links und Passwortfreigaben nicht mehr prüfen; mit einem neuen Wert gelten sie neu (alte Freigaben verfallen). `CONFIG_KEY` verschlüsselt das S3-Secret des Sicherungsziels: sichere ihn mit der `.env`; ohne ihn musst du das Secret neu eingeben. `SETUP_TOKEN` ist nach der Einrichtung bedeutungslos. Neue Werte erzeugst du mit `openssl rand -hex 32`.
