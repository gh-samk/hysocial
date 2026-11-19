# Backup und Wiederherstellung (Kurzfassung)

Die ausführliche Doku folgt in Schritt 13. Hier nur das Nötige.

## Was gesichert wird

- Der Worker sichert die SQLite-Datenbank täglich nach `${DATA_DIR}/backups/hysocial-<UTC-Zeit>.db` (Rechte `0600`).
  Er prüft die Kopie mit `PRAGMA integrity_check`, behält die neuesten `BACKUP_KEEP` (Standard 7, `0` = aus) und schreibt `status.json`.
- Einmal von Hand: `docker compose exec worker pnpm --filter @hysocial/worker backup`, oder in der Verwaltung "Jetzt sichern".
- **Nicht** gesichert: das Medienverzeichnis (`MEDIA_DIR`). Das sicherst du separat (rsync, Snapshot, S3-Versionierung).
- Eine Sicherung enthält Passwort-Hashes und Passkey-Schlüssel. Es gibt bewusst keinen Download über das Web; behandle die Dateien wie ein Passwort.
- Sie liegt auf derselben Platte wie die Daten und schützt deshalb nicht vor Plattenverlust. Hole sie regelmäßig ab.
  Als Option für laufende Replikation auf fremden Speicher eignet sich Litestream; es ist nicht eingebaut.

## Wiederherstellen

1. Dienste anhalten: `docker compose stop api worker web`.
2. Sicherung prüfen: `sqlite3 <datei> "pragma integrity_check"` muss `ok` liefern.
3. Aktuelle Datenbank beiseitelegen: im Datenverzeichnis `hysocial.db`, `hysocial.db-wal` und `hysocial.db-shm` verschieben.
4. Gewählte Sicherung als `hysocial.db` ins Datenverzeichnis kopieren (Rechte `0600`).
5. Dienste starten: `docker compose up -d`. Die Migrationen laufen beim Start. Dieselbe `.env` (`SESSION_SECRET`, `CONFIG_KEY`) verwenden.
6. Medien aus dem Medien-Backup zurückspielen und prüfen, ob Seite und Verwaltung die Daten zeigen.
