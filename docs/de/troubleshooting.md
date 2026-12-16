# Fehlersuche

Zuerst: `docker compose ps` (Zustand der Dienste) und `docker compose logs --tail 100 app worker caddy`.

## Der Dienst startet nicht oder bricht ab

`docker compose logs app` zeigt "Ungültige Konfiguration" mit den fehlerhaften Variablen, nie mit Werten. Häufig: ein Pflichtwert fehlt oder ist kürzer als 16 Zeichen, `APP_URL` ist keine `http(s)`-URL, SMTP-Paare sind unvollständig, bei `STORAGE_DRIVER=s3` fehlen S3-Werte. Siehe [Konfiguration](configuration.md). Der Installer verändert eine vorhandene `.env` nie.

## HTTPS und Caddy

- Kein Zertifikat: Zeigt die Domain auf den Server, sind 80 und 443 von außen offen, und steht in `APP_URL` die richtige `https://`-Adresse? `docker compose logs caddy` nennt den Grund.
- Lokal ohne HTTPS: `APP_URL=http://localhost` und `COOKIE_SECURE=false`. Öffne die Instanz genau unter dem Host aus `APP_URL`: Caddy beantwortet Anfragen an einen anderen Host (z. B. `127.0.0.1` statt `localhost`) mit einer leeren 200-Antwort. Bei `http://` sendet Caddy den HSTS-Header trotzdem mit; Browser ignorieren ihn über HTTP.
- Port belegt: ein anderer Webserver hält 80 oder 443. Beenden oder den Installer-Hinweis beachten.

## "403 csrf" oder Änderungen schlagen fehl / Origin und APP_URL

Die API lehnt jede ändernde Anfrage (POST, PUT, PATCH, DELETE) mit `403 {"error":"csrf"}` ab, wenn der `Origin`-Header nicht genau dem Ursprung aus `APP_URL` entspricht. Ursachen:

- Die Seite wird unter einer anderen Adresse geöffnet als `APP_URL` (`www.` vs. ohne, `http` vs. `https`, anderer Port, IP-Adresse statt Domain). Öffne die Instanz unter genau dieser Adresse oder korrigiere `APP_URL` und führe `docker compose up -d` aus.
- Ein Proxy davor entfernt oder verändert den `Origin`-Header.
- Das Setup meldet "Öffne die Seite über die Adresse deiner Instanz": dasselbe Problem.
- Ein veraltetes CSRF-Token nach Neuanmeldung: Seite neu laden.

## Upload bricht ab oder schlägt fehl

- Der Upload läuft in 8-MiB-Teilen und lässt sich fortsetzen: Seite neu öffnen und dieselbe Datei erneut wählen.
- `413`: die Datei ist größer als `MAX_UPLOAD_MB`. Erhöhen, `docker compose up -d` (Caddy bekommt den Wert dabei neu).
- Bricht er bei einer bestimmten Größe oder Dauer ab: Ein vorgeschalteter Proxy, CDN oder Hoster begrenzt Anfragegröße oder Laufzeit. Setze das Limit dort mindestens auf 8 MiB je Anfrage, ohne Puffern und ohne kurzes Zeitlimit.
- Platte voll: `df -h` und `docker system df`. Uploads liegen bis zur Verarbeitung in `${DATA_DIR}/tmp/uploads`.
- Beim Import (`413`, `400`, `507`) siehe [Export und Import](export-import.md).

## Beitrag bleibt auf "Wird verarbeitet" oder steht auf "Fehlgeschlagen"

- Bleibt er hängen: Läuft der Worker? `docker compose ps`, `docker compose logs worker`. Jobs werden bis zu dreimal versucht; hängende Jobs gibt der Worker nach 10 Minuten frei.
- "Fehlgeschlagen" nennt einen Fehlercode, der Worker-Log die Job-Zeile: `unsupported_format` (Container oder Codec nicht unterstützt), `corrupt` (Datei beschädigt oder ffmpeg-Fehler beim Lesen), `type_mismatch` (Inhalt passt nicht zum gewählten Typ, z. B. Video als Bild), `not_image` (kein lesbares Bild), `source_missing` (Quelldatei fehlt in `tmp/uploads`), `internal` (unerwarteter Fehler, etwa eine ffmpeg-Zeitüberschreitung; die Meldung steht im Worker-Log), `timeout` (der Job hing auch nach allen Versuchen).
- Nach Behebung "Wiederholen" in der Verwaltung, soweit die Quelldatei noch vorhanden ist; sonst erneut hochladen.
- ffmpeg und ffprobe stecken im Image. Läuft der Worker nicht im Compose-Image (eigener Betrieb), müssen beide im `PATH` liegen.

## Worker "unhealthy" (Heartbeat)

Der Worker schreibt alle 10 Sekunden `/data/worker.heartbeat`; der Check schlägt fehl, wenn die Datei älter als 60 Sekunden ist. Prüfe `docker compose logs worker`: Konfigurationsfehler (der Worker liest dieselbe `.env`), voller Datenträger, hängende Verarbeitung. Neustart: `docker compose restart worker`.

## SQLite "database is locked" / gesperrt

- Liegt `DATA_DIR` auf einem Netzwerk-Mount? Das ist nicht zulässig, siehe [Speicher](storage.md). Auf lokale Platte verschieben.
- Greift ein zweiter Stack, ein Backup-Werkzeug oder ein Editor auf dieselbe `hysocial.db` zu? Kopiere für Auswertungen eine Backup-Datei, nicht die laufende Datenbank.
- Kurze Sperren bis 5 Sekunden fängt die Software selbst ab.

## Passkey funktioniert nicht

- Passkeys sind an die Domain aus `APP_URL` gebunden (nur der Hostname). Wechselt die Domain oder öffnest du die Instanz unter einem anderen Hostnamen, funktionieren vorhandene Passkeys nicht; melde dich mit Passwort oder Wiederherstellungscode an und lege neue an.
- Passkeys brauchen HTTPS (Ausnahme: `localhost`) und einen unterstützten Browser oder ein Gerät mit Bildschirmsperre.
- Fehler beim Anlegen im Browser: Gerät, Passwortmanager oder Browser-Einstellung. Der Ablauf wurde mit einem echten Gerät noch nicht geprüft, siehe [Status](../../README.md#status-und-bekannte-grenzen).
- Passkeys verlangen Nutzerverifizierung (PIN, Fingerabdruck oder Gesicht, `userVerification: required`). Ein Gerät ohne Bildschirmsperre kann keinen Passkey anlegen. Mit einem echten Gerät noch nicht geprüft.
- Zu viele Versuche: die Instanz sperrt nach Fehlversuchen kurz (`429`), je IP-Adresse (und je IP und Konto beim Passwort). Nach 15 Minuten läuft das Fenster ab. Fehlversuche anderer Adressen sperren dich nicht aus; Passkey und Wiederherstellungscode bleiben unabhängig vom Konto-Zähler nutzbar.

## Passwort oder Zugang vergessen

- **Wiederherstellungscode:** `/login/recovery` mit E-Mail und einem der zehn Codes. Jeder Code gilt einmal. Danach unter "Einstellungen" neues Passwort oder Passkey einrichten und die Codes neu erzeugen. Das geht ohne das alte Passwort, solange die Anmeldung per Code höchstens 10 Minuten zurückliegt; danach verlangen diese Aktionen wieder das Passwort. Nach dem Setzen eines neuen Passworts beginnt eine neue Sitzung; weitere sensible Aktionen (zum Beispiel einen Passkey hinzufügen) verlangen dann das neue Passwort. Export, Import und das Entfernen von Zugängen verlangen weiter das Passwort.
- **Reset per Mail:** nur wenn `SMTP_*` gesetzt ist. Der Link gilt 30 Minuten und einmal. Ohne SMTP gibt es keine Reset-Funktion.
- **Alles verloren:** Es gibt kein Werkzeug, das Zugangsdaten über die Oberfläche oder per Befehl zurücksetzt. Halte Wiederherstellungscodes und Backups bereit. Ein Eingriff in die Datenbank ist nicht vorgesehen und nicht dokumentiert.
- Ein Passwortwechsel (Einstellungen oder Reset) beendet alle Sitzungen.

## Setup-Link ungültig

Der Link gilt einmal. Ist die Instanz schon eingerichtet, zeigt er "bereits eingerichtet". Vor der Einrichtung: der `SETUP_TOKEN` aus der `.env` muss exakt im Link stehen (`/setup?token=...`). Unter saas-instant kommt der Link per E-Mail (Spam-Ordner prüfen); `/setup` ohne Code nimmt ihn zum Einfügen entgegen.

## Tweets fehlen oder Videos starten nicht von selbst

- Der Navigationspunkt "Tweets", `/notes`, `/n/<id>` und `/feed/notes.xml` antworten mit 404, wenn "Tweets" in den Einstellungen (Reiter "Inhalt") aus ist; das ist der Standard. Tweets mit "Privat" sieht nur die Inhaberin, solche mit "Nur mit Link" stehen in keiner Liste.
- Ein Tweet wird abgelehnt bei mehr als 200 Zeichen (gezählt als Unicode-Zeichen, ein Emoji zählt 1), mehr als 6 Zeilen oder Steuerzeichen.
- Autoplay ist aus, wenn "Videos im Feed stumm automatisch abspielen" aus ist oder der Browser reduzierte Bewegung oder Datensparmodus meldet. Ton startet nie von selbst. Auf iOS und Safari ist das Verhalten noch nicht auf einem Gerät geprüft.

## Es gibt keinen Navigationspunkt "Feed"

Das ist so gewollt: Start ist der Einstieg in alle Beiträge. "Alles" zeigt Reihen je Inhaltsart, jeder andere Filter in der Filterleiste (Bilder, Reels, Videos, Podcasts, Tweets) ist ein Feed. Die Adressen `/feed`, `/images`, `/reels`, `/videos` bleiben als Direktlinks erhalten.

## Eine Inhaltsart oder ein Reiter fehlt

Ausgeschaltete Inhaltsarten (Einstellungen, Reiter "Inhalt") fehlen in Navigation, Filterleiste, Startseite, Suche und "Mehr"; ihre Adresse zeigt "... sind abgeschaltet" mit Status 404. Die Inhaberin sieht auf der Startseite einen Hinweis mit Link zu den Einstellungen. Nach dem Einschalten ist alles wieder da. Ein Einstellungs-Reiter lässt sich per Adresse wählen: `/admin/settings?tab=look`, `content`, `security` oder `ai`.

## KI-Zugang: 401 oder 404

- **404** von `/mcp`: Der KI-Zugang ist aus (Standard). Einschalten unter Einstellungen, Reiter "KI-Zugang". Auch mit gültigem Schlüssel antwortet die Adresse dann 404.
- **401** (mit `WWW-Authenticate: Bearer`): Schlüssel fehlt, ist falsch geschrieben, abgelaufen oder widerrufen; die Fälle sehen gleich aus. Ein Schlüssel wird nur einmal angezeigt; ist er weg, erstelle einen neuen und widerrufe den alten.
- **403** `forbidden_origin`: `Origin` oder `Host` passen nicht zu `APP_URL`. Der Client muss die Adresse aus `APP_URL` verwenden.
- **429**: mehr als 60 Aufrufe pro Minute je Schlüssel. Ein Werkzeug meldet "Stufe reicht nicht", wenn der Schlüssel nur lesen oder Entwürfe anlegen darf. Einzelheiten: [KI-Zugang](mcp.md).

## Sicherungsziel (S3) lässt sich nicht speichern

Gespeichert wird erst nach erfolgreichem "Verbindung testen". "Adressen im privaten Netz sind nicht erlaubt" heißt: Der Endpunkt zeigt auf Loopback, ein privates Netz oder eine Link-Local-Adresse; nimm die öffentliche Adresse des Anbieters. Andere Meldungen nennen den Grund (Server nicht gefunden, Zugriff verweigert, Bucket fehlt). Das Secret wird nie wieder angezeigt; zum Ändern gibst du ein neues ein. Ein Wechsel verschiebt vorhandene Sicherungen nicht, siehe [Backup](backup.md).

## Titelbild wird abgelehnt

Erlaubt sind JPG, PNG und WebP bis 5 MB, mindestens 640 Pixel breit bei Videos und 360 bei Reels. Weicht das Seitenverhältnis ab, wird mittig zugeschnitten (nichts wird gestreckt). Das Panel "Titelbild" gibt es nur bei fertigen Videos und Reels; "Automatisch" stellt das Bild aus dem Video wieder her. Ein eigenes Titelbild überschreibt die Verarbeitung nicht.

## Suche findet nichts

Der Suchindex wird beim Start der API geprüft und bei Abweichung neu aufgebaut ("Suchindex neu aufgebaut" im Log). Ein Neustart von `app` genügt. Gefunden werden nur öffentliche, fertige Beiträge.

## Einbetten wird blockiert

Prüfe die Einbettungsrichtlinie unter "Teilen und Feeds". Setzt ein Proxy eigene Frame-Header für `/embed/*`, überschreibt er sie. Passwort- und private Beiträge lassen sich nie einbetten.

## Statistik bleibt leer

"Statistik" in den Einstellungen (Reiter "Inhalt") muss an sein. Inhaberin, Bots, Einbettungen und nicht öffentliche Beiträge zählen nicht, ein wiederholter Aufruf desselben Besuchers innerhalb von 30 Minuten ebenfalls nicht (eindeutige Besuche), siehe [Statistik und Datenschutz](privacy.md).
