# Konfiguration

Alles läuft über Umgebungsvariablen aus der `.env` (Vorlage: [`.env.example`](../../.env.example)). `app` und `worker` lesen dieselbe Datei. Leere Werte zählen als nicht gesetzt. Ist die Konfiguration ungültig, beendet sich der Prozess beim Start und nennt alle fehlerhaften Variablen, nie deren Werte. Quelle der Tabelle ist `packages/config/src/env.ts`.

## Pflichtwerte

| Variable         | Standard | Wirkung                                                                                                                                                                                                |
| ---------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `APP_URL`        | -        | Öffentliche Adresse (`https://hy.example.org`). Bestimmt die Caddy-Site und damit HTTPS, die erlaubte Herkunft (`Origin`) für Änderungen, die Passkey-Domain, Links in Mails und die Einbettungs-URLs. |
| `SETUP_TOKEN`    | -        | Einmal-Token für `/setup?token=...`. Mindestens 16 Zeichen. Verbraucht sich mit der Einrichtung.                                                                                                       |
| `METRICS_TOKEN`  | -        | Bearer-Token für `GET /api/metrics`. Mindestens 16 Zeichen.                                                                                                                                            |
| `SESSION_SECRET` | -        | Mindestens 16 Zeichen. Signiert CSRF-Token, Datei-Links, Passwortfreigaben und den internen Zählaufruf. Ändern macht diese ungültig. Bei einer Wiederherstellung denselben Wert behalten.              |
| `CONFIG_KEY`     | -        | Mindestens 16 Zeichen. Verschlüsselt das S3-Secret des Sicherungsziels und die IBAN der Organisation (AES-256-GCM). Setzen, sichern und nicht ändern, sonst müssen Secret und IBAN neu eingegeben werden.                                  |

## Allgemein

| Variable         | Standard     | Wirkung                                                                                                                              |
| ---------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`       | `production` | `development`, `production` oder `test`.                                                                                             |
| `DATA_DIR`       | `/data`      | Datenverzeichnis mit SQLite-Datei, `tmp/`, `backups/`. Im Compose-Betrieb fest `/data` (Volume). Nie auf einen Netzwerk-Mount legen. |
| `DEFAULT_LOCALE` | `de`         | `de` oder `en`. Rückfall für die Oberflächensprache, wenn weder Besucherwahl noch Browsersprache passen.                             |
| `PORT`           | `3001`       | Port der API im Container. Caddy erwartet 3001; nur ändern, wenn du auch die Caddyfile anpasst.                                      |
| `COOKIE_SECURE`  | `true`       | `true` oder `false`. `false` nur bei `http://` (lokaler Test). Mit `true` heißt das Sitzungscookie `__Host-session`.                 |

## E-Mail (optional)

Ohne SMTP gibt es keinen Passwort-Reset per Mail (Wiederherstellungscodes bleiben möglich). Die Paare müssen vollständig sein, sonst bricht der Start ab.

| Variable                 | Standard | Wirkung                                                                                                |
| ------------------------ | -------- | ------------------------------------------------------------------------------------------------------ |
| `SMTP_HOST`, `SMTP_FROM` | leer     | Mailserver und Absender. Nur zusammen setzen.                                                          |
| `SMTP_PORT`              | `587`    | Port (1 bis 65535). `465` nutzt implizites TLS, sonst wird STARTTLS erzwungen; Klartext gibt es nicht. |
| `SMTP_USER`, `SMTP_PASS` | leer     | Zugangsdaten. Nur zusammen setzen.                                                                     |

## Medien und Speicher

| Variable                                                     | Standard            | Wirkung                                                                                                          |
| ------------------------------------------------------------ | ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `MAX_UPLOAD_MB`                                              | `4096`              | Größte Datei in MiB (1 bis 102400). Gilt in der API, als Caddy-Limit für `/api/uploads` und beim Import je Datei. |
| `STORAGE_DRIVER`                                             | `local`             | `local` oder `s3`.                                                                                               |
| `MEDIA_DIR`                                                  | `${DATA_DIR}/media` | Zielordner bei `local`. Darf ein Storagebox-Mount sein, siehe [Speicher](storage.md).                            |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | leer                | Pflicht bei `s3` (sonst Abbruch beim Start). `S3_ENDPOINT` ist eine `http(s)`-URL, Zugriff im Path-Style.        |
| `S3_REGION`                                                  | `us-east-1`         | Region für die Signatur.                                                                                         |

## Betrieb

| Variable        | Standard | Wirkung                                                                                                           |
| --------------- | -------- | ----------------------------------------------------------------------------------------------------------------- |
| `MAX_IMPORT_MB` | `20480`  | Größtes Import-Archiv in MiB (1 bis 1048576). Auch das Caddy-Limit für `/api/import`.                |
| `BACKUP_KEEP`   | `7`      | Anzahl aufbewahrter Datenbank-Backups (0 bis 365). `0` schaltet die automatischen Backups und "Jetzt sichern" ab. |
| `BACKUP_S3_ALLOW_PRIVATE` | `false` | Erlaubt für das S3-Sicherungsziel Endpunkte in privaten Netzen (z. B. MinIO im Docker-Netz). |

## Organisationsdaten (optional)

Nur unter [saas-instant](organisation.md) (Instanz-Vertrag 2). Alle drei Variablen zusammen oder keine; bei einem Teil startet die App trotzdem, schaltet den Abgleich ab und warnt laut im Log. Ohne sie läuft HySocial eigenständig und die Organisationsdaten bleiben lokal.

| Variable                   | Standard | Wirkung                                                                                                       |
| -------------------------- | -------- | ------------------------------------------------------------------------------------------------------------- |
| `ORGANISATION_TOKEN`       | leer     | Bearer-Token, mit dem die Verwaltung `GET`/`PUT /api/organisation` aufruft. Mindestens 32 Zeichen.            |
| `ORGANISATION_SIGNING_KEY` | leer     | Schlüssel, mit dem HySocial seine Änderungsmeldung signiert. Mindestens 32 Zeichen.                           |
| `ORGANISATION_NOTIFY_URL`  | leer     | `http(s)`-Adresse der Änderungsmeldung; der letzte Pfadteil ist die Instanz-Kennung.                          |

## Nicht in `env.ts`

| Variable           | Wirkung                                                                                                                                                    |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HYSOCIAL_VERSION` | Nur mit `docker/compose.image.yaml`: Image-Version, Standard `latest`.                                                                                     |
| `HYSOCIAL_DOMAIN`  | Nur für den Installer: Domain, wenn `--domain` fehlt.                                                                                                      |
| `API_URL`          | Adresse der API für den Web-Prozess. Standard `http://127.0.0.1:3001`; im Container nicht ändern. Für die Entwicklung siehe [Entwicklung](development.md). |

`MAX_UPLOAD_MB` und `MAX_IMPORT_MB` erreichen Caddy über `compose.yaml`. Nach einer Änderung `docker compose up -d` ausführen, damit `caddy` die neuen Werte bekommt.
