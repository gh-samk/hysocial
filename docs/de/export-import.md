# Export und Import

Der Export ist ein offenes, unkomprimiertes TAR-Archiv mit deinen Originalen und Metadaten. Er dient dem Umzug auf eine andere Instanz und als lesbare Sicherung der Inhalte. Das Datenbank-Backup ersetzt er nicht ([Backup](backup.md)). Beides findest du in der Verwaltung unter "Daten".

## Export

1. In der Verwaltung unter "Daten" den Export starten und dich erneut bestätigen (Passwort; wer kein Passwort hat, braucht eine höchstens 10 Minuten alte Sitzung).
2. Die Instanz stellt ein Einmal-Ticket aus (60 Sekunden gültig, an deine Sitzung gebunden) und der Browser lädt `hysocial-export-<Datum>.tar` direkt herunter. Es ist höchstens ein Export gleichzeitig möglich, und 5 Tickets pro Stunde.

Die Datei wird gestreamt. Weil das Manifest die SHA-256 jeder Datei vorn enthält, liest die Instanz die Originale zweimal (erst hashen, dann senden); bei großen Archiven dauert das entsprechend.

Inhalt des Archivs:

- `manifest.json` (immer der erste Eintrag): `format: "hysocial-archive"`, `version: 1`, Zeitpunkt, App-Version, alle Beiträge (öffentliche ID, Typ, Titel, Beschreibung, Sichtbarkeit, Veröffentlichungsdatum, Staffel/Folge, explizit, Tags, Datei mit Pfad, Größe, SHA-256 und MIME-Hinweis), Sammlungen (mit Reihenfolge), Kurzbeiträge („Gedanken“: öffentliche ID, Text, Sichtbarkeit, Erstellungsdatum; liegen nur im Manifest, nicht als Datei), Einstellungen (Titel, Beschreibung, Sprache, Autor, Kategorie, explizit, Cover, Einbettungsrichtlinie, Theme, Statistik an/aus, Kurzbeiträge an/aus, Autoplay) und eine Liste der ausgelassenen Beiträge.
- Kompatibilität: Die Archivversion bleibt 1. Alte Archive ohne Kurzbeiträge lassen sich weiter importieren. Eine ältere HySocial-Version, die dieses Archiv importiert, ignoriert die Kurzbeiträge still.
- `README.txt` (zweisprachig).
- `media/<öffentliche-ID>/original.<Endung>` je Beitrag.

Nicht enthalten: Konto und E-Mail-Adresse, Passwort-Hashes, Passkeys, Wiederherstellungscodes, Sitzungen, `.env` und Geheimnisse, Statistik, Theme, der Statistik-Schalter und die erzeugten Varianten (sie sind aus den Originalen ableitbar). Beiträge mit Passwortschutz werden als `private` exportiert, das Passwort wird nie exportiert. Beiträge im Status "Wird verarbeitet" oder "Fehlgeschlagen" werden ausgelassen und im Manifest vermerkt.

Das Archiv lässt sich mit Standardwerkzeugen lesen, zum Beispiel `tar -tf hysocial-export-<Datum>.tar` und `tar -xOf hysocial-export-<Datum>.tar manifest.json`.

## Import

1. Auf der Ziel-Instanz die Einrichtung abschließen (ein Konto muss existieren).
2. In der Verwaltung unter "Daten" das Archiv wählen und über "Einstellungen übernehmen" festlegen, ob die Einstellungen aus dem Archiv gelten sollen. Danach erneut bestätigen. Der Upload zeigt Fortschritt und lässt sich abbrechen.
3. Der Worker prüft die Dateien und erzeugt die Varianten. Bis dahin stehen die Beiträge auf "Wird verarbeitet"; öffentliche Beiträge erscheinen in der Suche, sobald sie fertig sind.

Regeln:

- **Additiv.** Vorhandene Beiträge werden nie überschrieben. Importierst du dasselbe Archiv zweimal, entstehen Duplikate.
- Die öffentliche ID (`/p/<id>`) bleibt erhalten, wenn sie frei ist; sonst vergibt die Instanz eine neue, und Sammlungen verweisen darauf. Der Bericht nennt, wie viele IDs neu vergeben wurden.
- Alles oder nichts: bei einem Fehler oder Abbruch wird alles zurückgerollt (Datenbank unverändert, temporäre Dateien und abgelegte Dateien entfernt).
- Der Reader akzeptiert nur, was der Export erzeugt: feste Pfade `media/<id>/original.<ext>`, nur reguläre Dateien, keine doppelten Namen, Größe und SHA-256 müssen zum Manifest passen, höchstens 100 000 Einträge, Manifest höchstens 16 MB.
- Der Dateityp aus dem Archiv ist nur ein Hinweis. Der Worker prüft den Inhalt und setzt Beiträge mit abweichendem Inhalt auf "Fehlgeschlagen".
- Eine unbekannte Archiv-Version wird abgelehnt (HTTP 422).

Grenzen: `MAX_IMPORT_MB` (Gesamtgröße, Standard 20480), `MAX_UPLOAD_MB` (je Datei). Es läuft höchstens ein Import gleichzeitig. Vor dem Start wird der freie Platz geprüft; während des Imports liegen die Dateien kurz doppelt auf der Platte (`tmp/import`, dann Speicher). Ein eigener Reverse-Proxy darf den Body nicht puffern und braucht ein Limit mindestens in Archivgröße.

## Umzug auf eine neue Instanz

1. Neue Instanz installieren und einrichten ([Schnellstart](quickstart.md)).
2. Auf der alten Instanz exportieren, auf der neuen importieren.
3. Warten, bis alle Beiträge "fertig" sind, Stichproben prüfen.
4. Domain umstellen. Wechselt die Domain, sind **Passkeys ungültig** (sie sind an die Domain gebunden): melde dich mit Passwort oder Wiederherstellungscode an und lege neue Passkeys an. Das Konto selbst wird nicht übertragen, du legst es bei der Einrichtung neu an.
5. Danach neu einstellen, was nicht im Archiv ist: Passwortschutz der Beiträge, Theme, Statistik-Schalter. Statistik wird nicht übertragen.
