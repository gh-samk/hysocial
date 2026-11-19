# Statistik und Datenschutz für Betreiber

Dieses Dokument beschreibt, was die Software speichert, damit du deine Pflichten selbst prüfen kannst. Es ist **keine Rechtsberatung**.

## Statistik

- Die Instanz zählt Aufrufe (Beitragsseite) und Wiedergaben (Start der Medien-Datei) je Beitrag und Tag. In der Datenbank steht pro Zeile nur: Beitrag, Tag (UTC), Anzahl Aufrufe, Anzahl Wiedergaben (Tabelle `stat_daily`).
- Gespeichert werden **keine** IP-Adresse, **kein** User-Agent, **keine** Besucher-ID, **kein** Hash und kein Cookie. Es gibt keine Zähler pro Besucher: die Zahlen heißen "Aufrufe", nicht "Besucher".
- Der User-Agent wird nur im Moment des Aufrufs ausgewertet, um bekannte Bots, Link-Vorschauen und Kommandozeilen-Clients grob auszufiltern. Er wird nicht gespeichert oder geloggt.
- Nicht gezählt werden: der Besitzer (angemeldet), Einbettungen (`/embed/*`), `HEAD`-Anfragen, Beiträge, die nicht öffentlich oder "nur mit Link" sind (Passwort-Beiträge nur nach Freigabe), nicht fertige Beiträge und Teilabrufe einer Datei (Vorspulen). Die Zahlen sind deshalb Näherungswerte; die Bot-Erkennung ist eine grobe Heuristik.
- Pro Beitrag werden höchstens 600 Zählvorgänge pro Minute angenommen, damit Skripte die Zahlen nicht beliebig aufblähen.
- Aufbewahrung: 730 Tage (24 Monate, fest im Code). Älteres löscht die API beim Start und der Worker täglich. Wird ein Beitrag gelöscht, verschwinden seine Zähler.
- Abschalten: Einstellungen, "Statistik". Dann wird nicht mehr gezählt; vorhandene Zahlen bleiben sichtbar.
- Die Statistik ist nicht im Export enthalten, wohl aber in Datenbank-Backups.
- Anzeige: Verwaltung, je Beitrag Summe und die letzten 30 Tage, plus die Top 5 der Instanz.

## Was sonst gespeichert wird

| Daten             | Wo                           | Inhalt und Dauer                                                                                                                                                                                       |
| ----------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Konto             | SQLite                       | Anzeigename, E-Mail-Adresse, Passwort-Hash (Argon2id), Passkey-Daten, Hashes der Wiederherstellungscodes. Bis zum Löschen der Instanz.                                                                 |
| Sitzungen         | SQLite                       | Hash der Sitzungs-ID, Anlage- und Ablaufzeit. Keine IP, kein User-Agent. 14 Tage.                                                                                                                      |
| Inhalte           | SQLite und Speicher          | Beiträge, Tags, Sammlungen, Einstellungen, Dateien. Bis zum Löschen.                                                                                                                                   |
| Rate-Limit-Zähler | SQLite, Tabelle `rate_limit` | Nur **gehashte Schlüssel** (HMAC-SHA256 mit einem aus `SESSION_SECRET` abgeleiteten Schlüssel, 32 Hex-Zeichen), dazu Zähler und Fensterbeginn. IP- und E-Mail-Adressen stehen nicht im Klartext darin. |
| Reset-Anfragen    | SQLite                       | Hash des Reset-Tokens, Ablauf nach 30 Minuten (nur mit SMTP).                                                                                                                                          |

Zu den Rate-Limit-Zählern: Sie sind eine Datenbank-Tabelle, kein reiner Arbeitsspeicher. Gezählt wird je Schlüssel aus IP-Adresse (Anmeldung, Wiederherstellung, Passkey-Anfragen, Passwortfreigabe, Suche, Einrichtung) oder E-Mail-Adresse (Anmeldung, Reset), gespeichert wird aber nur der HMAC-Wert; eine Rückrechnung auf die Adresse ist ohne `SESSION_SECRET` nicht möglich. Fenster dauern 15 Minuten, bei der Suche 1 Minute. Abgelaufene Zeilen löscht der Worker alle 10 Minuten und die API beim Start; spätestens eine Stunde nach Fensterbeginn sind sie weg. Backups können Zeilen aus dieser Zeit enthalten, aber ohne Klartextadressen.

Im Arbeitsspeicher bleiben nur: Passkey-Challenges, Export-Tickets (60 Sekunden), die Obergrenze gleichzeitiger Anmeldeprüfungen und die Zählgrenze je Minute.

## Cookies und Browser-Speicher

- Besucher: keine Cookies, außer `__Host-unlock-<Beitrag>` (12 Stunden, `HttpOnly`) nach erfolgreicher Passwortfreigabe eines Beitrags. Mit `COOKIE_SECURE=false` fehlt der Präfix `__Host-`.
- Besitzer: Sitzungscookie `__Host-session` (14 Tage, `HttpOnly`, `SameSite=Strict`) nach der Anmeldung.
- Die Einbettungsseite setzt nie ein Cookie.
- `localStorage` im Browser des Besuchers: `theme` (hell/dunkel) und `lang` (Sprache), nur wenn er sie umschaltet. Die Werte verlassen den Browser nicht.
- Die Seiten laden keine externen Schriften, Skripte oder Tracker (laut Quelltext der Oberfläche); die Fußzeile verlinkt nur den Quellcode.

## Logs

- API und Web schreiben nach stdout (`docker compose logs`). Zugriffsprotokolle gibt es nicht. Fehler werden mit Fehlernamen geloggt, nicht mit Inhalten, Passwörtern, Tokens oder IP-Adressen.
- Der Worker loggt Job-IDs, Fehlercodes und Backup-Dateinamen mit Größe.
- Caddy schreibt in der mitgelieferten Konfiguration keine Zugriffsprotokolle. Aktivierst du sie, landen IP-Adressen und URLs darin, beim Export auch das Einmal-Ticket in der Adresse (60 Sekunden, einmal nutzbar). Das gilt auch für einen vorgeschalteten Proxy oder Hoster.
- Docker begrenzt Container-Logs standardmäßig nicht, siehe [Betrieb](operations.md#logs).

## Hinweise für Betreiber (selbst prüfen)

Du bist der Betreiber der Instanz und in der Regel die verantwortliche Stelle. Prüfe selbst, was für dich gilt, insbesondere:

- **Impressum und Datenschutzerklärung:** HySocial erzeugt keine. Beschreibe darin, was oben steht (Zähler, Sitzungs- und Freigabe-Cookies, Rate-Limit mit gehashten Schlüsseln, Logs, Hoster, Mail-Versand).
- **Rechtsgrundlage und Einwilligung:** ob für die anonymen Zähler oder die technisch notwendigen Cookies eine Einwilligung nötig ist, hängt von Land und Auslegung ab. Du kannst die Statistik abschalten.
- **Auftragsverarbeitung:** Hoster, S3-Anbieter, Storagebox-Anbieter und SMTP-Dienst verarbeiten Daten für dich; prüfe Verträge und Serverstandorte.
- **Inhalte Dritter:** Personen auf Bildern und Videos, Urheber- und Nutzungsrechte, Altersangaben (`explizit`).
- **Betroffenenrechte:** Auskunft, Löschung und Berichtigung musst du selbst bedienen. Beiträge löschen entfernt Datei, Varianten und Zähler; Backups und Exporte, die du abgelegt hast, bleiben bestehen, bis du sie löschst.
- **Sicherheit:** Zugang zum Server, Backups (enthalten Hashes und Passkey-Schlüssel), `.env` und Export-Archive (enthalten alle Originale, auch private) schützen und nur verschlüsselt ablegen.
- **Metadaten in Dateien:** Originale können GPS und Geräte-Daten enthalten. Sie werden nie an Dritte ausgeliefert. Die Varianten für Besucher werden neu erzeugt, ohne die Metadaten zu übernehmen (sharp entfernt sie standardmäßig, ffmpeg läuft mit `-map_metadata -1`); an echten Dateien ist das noch nicht geprüft.
