# Sicherheit / Security

## Deutsch

### Meldeweg

Melde Sicherheitslücken nicht öffentlich und nicht als Issue, sondern über [GitHub Security Advisories](https://github.com/gh-samk/hysocial/security/advisories/new) (Reiter "Security", dann "Report a vulnerability"). Beschreibe Auswirkung und Schritte zum Nachstellen. Hänge keine echten Zugangsdaten oder Personendaten an. Ich antworte in der Regel innerhalb von 7 Tagen und stimme mit dir ab, wann ein Fix veröffentlicht wird.

### Unterstützte Versionen

Unterstützt wird jeweils die neueste veröffentlichte Version. Solange es nur 0.x gibt, ist das die neueste 0.x-Version; ab 1.0 die neueste 1.x-Version. Ältere Versionen bekommen keine Korrekturen, aktualisiere vorher ([Update und Rollback](docs/de/operations.md#update-und-rollback)).

### Umfang

Im Umfang: der Code in diesem Repository (API, Web, Worker, Pakete), das Docker-Image und die mitgelieferte Compose- und Caddy-Konfiguration, der Installer `install.sh`. Typische Themen: Rechteprüfung an Dateien und Sichtbarkeit, Anmeldung und Sitzungen, CSRF und Origin, Upload, Import (Archiv-Parser), Einbettung und Frame-Schutz, Injection, Offenlegung von Geheimnissen.

Nicht im Umfang: Schwachstellen in Abhängigkeiten selbst (bitte beim jeweiligen Projekt melden; Hinweise auf unsere Nutzung sind willkommen), Fehlkonfiguration beim Betreiber (offene Ports, `.env` im falschen Modus, ungesicherte Backups), reine Überlastungsangriffe, Social Engineering, und Tests gegen Instanzen, die nicht dir gehören.

### Bekannte Grenzen

Eine unabhängige Sicherheitsprüfung hat noch nicht stattgefunden; sie ist vor 1.0 vorgesehen. Bekannt und bewusst offen:

- **Rate-Limit:** Die Zähler für Fehlversuche liegen in der Datenbank. Die Obergrenze gleichzeitiger Anmeldeprüfungen (und damit ein kleines Überschreiten des Limits), Passkey-Challenges, Export-Tickets und die Zählgrenze der Statistik liegen im Speicher des einzelnen API-Prozesses. Vorgesehen ist ein API-Prozess; mit mehreren Prozessen gelten sie je Prozess.
- **Kein TOTP / zweiter Faktor:** Anmeldung per Passkey oder Passwort. Wiederherstellungscodes und (nur mit SMTP) Reset per Mail sichern den Zugang; sie sind kein zweiter Faktor.
- **Client-IP** für das Rate-Limit stammt aus der Socket-Adresse oder, bei privatem Proxy, dem letzten `X-Forwarded-For`-Eintrag. Hinter einem eigenen Proxy muss dieser den Header korrekt setzen. Steht ein weiterer Proxy vor Caddy, teilen sich alle Besucher eine IP und die Limits: `trusted_proxies` in Caddy setzen und die API (Port 3001) wo möglich nur an 127.0.0.1 binden ([Betrieb](docs/de/operations.md)).
- **Verwaiste tus-Dateien:** Abgebrochene Uploads können Dateien in `tmp/uploads` ohne zugehörige Zeile hinterlassen; sie werden nicht automatisch aufgeräumt.
- **Import übernimmt Sichtbarkeit:** Ein Archiv mit `visibility: public` macht die importierten Beiträge sofort öffentlich. Importiere nur Archive, denen du vertraust, und prüfe die Sichtbarkeit danach.
- **Dateirechte ohne Docker:** Ohne das mitgelieferte Image setzt die Software keine strengen Dateirechte für `DATA_DIR` (Backups ausgenommen: `0700`/`0600`); Rechte und Benutzer legt der Betreiber fest.
- **Lieferkette:** GitHub Actions sind per Tag statt per Commit-SHA festgelegt, das Basis-Image ohne Digest, und `pnpm audit` meldet 2 moderate Treffer in Entwicklungsabhängigkeiten (nicht im Laufzeitpfad).
- **Weiches Konto-Limit:** Nach 50 Fehlversuchen in 15 Minuten auf ein Konto (aus mehreren IPs) wird der Passwort-Login verzögert (`429`); Passkey und Wiederherstellungscode bleiben nutzbar.
- Das Image führt die API mit `tsx` und enthält `node_modules` samt Entwicklungsabhängigkeiten.
- Backups enthalten Passwort-Hashes und Passkey-Schlüssel, Exporte enthalten alle Originale (auch private). Beide sind vertraulich und liegen unverschlüsselt dort, wo du sie ablegst.
- Die Caddyfile, der Docker-Build und der Passkey-Ablauf mit echtem Gerät sind noch nicht in einer echten Umgebung geprüft ([Status](README.md#status-und-bekannte-grenzen)).

### Bereits umgesetzt

Origin-Prüfung und CSRF-Token bei allen ändernden Anfragen, Argon2id für Passwörter und Wiederherstellungscodes, Sitzungscookie `__Host-session` (`HttpOnly`, `SameSite=Strict`), erneute Bestätigung vor sensiblen Aktionen (Passwort ändern, Passkey, Codes, Export, Import), Dateiauslieferung nur nach Rechteprüfung (Originale nur für den Besitzer), Frame-Schutz, strenge Prüfung von Import-Archiven, Logs ohne Geheimnisse.

### Hinweise für Betreiber

`.env` mit Rechten `0600` und getrennt gesichert, nur 80 und 443 öffnen, Backups und Exporte verschlüsselt und außerhalb des Servers ablegen, Updates einspielen, Docker-Logs begrenzen, und Betreiberpflichten selbst prüfen ([Statistik und Datenschutz](docs/de/privacy.md)).

## English

### How to report

Please do not report vulnerabilities publicly or as an issue. Use [GitHub Security Advisories](https://github.com/gh-samk/hysocial/security/advisories/new) (tab "Security", then "Report a vulnerability"). Describe the impact and steps to reproduce. Do not attach real credentials or personal data. I usually reply within 7 days and will coordinate with you on when a fix is published.

### Supported versions

Only the latest released version is supported. While only 0.x exists, that is the latest 0.x; from 1.0 the latest 1.x. Older versions get no fixes; update first ([Update and rollback](docs/en/operations.md#update-and-rollback)).

### Scope

In scope: the code in this repository (API, web, worker, packages), the Docker image and the shipped Compose and Caddy configuration, the `install.sh` installer. Typical topics: permission checks on files and visibility, sign-in and sessions, CSRF and origin, upload, import (archive parser), embedding and frame protection, injection, disclosure of secrets.

Out of scope: vulnerabilities in dependencies themselves (please report them to the respective project; hints about our use are welcome), operator misconfiguration (open ports, `.env` with the wrong mode, unprotected backups), pure overload attacks, social engineering, and testing against instances that are not yours.

### Known limits

No independent security review has taken place yet; one is planned before 1.0. Known and deliberately open:

- **Rate limit:** the failure counters live in the database. The cap on concurrent sign-in checks (and with it a small overshoot of the limit), passkey challenges, export tickets and the statistics counting limit live in the memory of the single API process. One API process is intended; with several processes they apply per process.
- **No TOTP / second factor:** sign-in by passkey or password. Recovery codes and (only with SMTP) reset by mail secure access; they are not a second factor.
- **Client IP** for the rate limit comes from the socket address or, behind a private proxy, the last `X-Forwarded-For` entry. Behind a proxy of your own it must set the header correctly. If another proxy sits in front of Caddy, all visitors share one IP and the limits: set `trusted_proxies` in Caddy and bind the API (port 3001) to 127.0.0.1 where possible ([Operations](docs/en/operations.md)).
- **Orphaned tus files:** aborted uploads can leave files in `tmp/uploads` without a matching row; they are not cleaned up automatically.
- **Import keeps visibility:** an archive with `visibility: public` makes the imported posts public immediately. Import only archives you trust and check the visibility afterwards.
- **File permissions without Docker:** without the shipped image the software sets no strict file permissions for `DATA_DIR` (backups excepted: `0700`/`0600`); the operator sets permissions and user.
- **Supply chain:** GitHub Actions are pinned by tag instead of commit SHA, the base image has no digest, and `pnpm audit` reports 2 moderate findings in development dependencies (not in the runtime path).
- **Soft account limit:** after 50 failed attempts in 15 minutes on one account (from several IPs) password sign-in is delayed (`429`); passkey and recovery code stay usable.
- The image runs the API with `tsx` and contains `node_modules` including development dependencies.
- Backups contain password hashes and passkey keys, exports contain all originals (private ones too). Both are confidential and are stored unencrypted wherever you put them.
- The Caddyfile, the Docker build and the passkey flow with a real device have not yet been checked in a real environment ([Status](README.md#status-and-known-limits)).

### Already in place

Origin check and CSRF token on all changing requests, Argon2id for passwords and recovery codes, session cookie `__Host-session` (`HttpOnly`, `SameSite=Strict`), re-confirmation before sensitive actions (change password, passkey, codes, export, import), file delivery only after a permission check (originals for the owner only), frame protection, strict checking of import archives, logs without secrets.

### Notes for operators

Keep `.env` at mode `0600` and backed up separately, open only 80 and 443, store backups and exports encrypted and off the server, apply updates, limit Docker logs, and check operator duties yourself ([Statistics and privacy](docs/en/privacy.md)).
