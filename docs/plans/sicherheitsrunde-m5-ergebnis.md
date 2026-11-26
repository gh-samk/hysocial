# Sicherheitsrunde m5: Ergebnis

Stand: Commits 29a973f bis e53f856 (HEAD), geprüft am 2026-11-26. Kein Code geändert.

Ergebnis: **0 KRITISCH, 3 WARNUNG, 9 HINWEIS.** Verdikt FINDINGS. Nach Behebung von S1 bis S3 freigabefähig.

Nicht vollständig geprüft (Zeitlimit 30 Minuten): Schwerpunkt 4 (Anmeldeseiten, Passwort-Änderung, CSP) und
Schwerpunkt 5 (Feed, Player, Sheets, Tastatur/Fokus) nur stichprobenartig; der Abgleich mit `docs/design/m5-spec.md`
beschränkte sich auf die Schalter.

## Findings

### KRITISCH

Keine.

### WARNUNG

- **[S1] `apps/api/src/mcp/upload.ts:64-78, 155-156` und `apps/api/src/mcp/server.ts:152-153`: Tageslimit per
  Parallelität umgehbar.** `checkQuota` zählt Protokollzeilen, die erst nach dem Werkzeuglauf entstehen; dazwischen
  liegen bei `upload_media_small` mehrere `await`. Szenario (nachgestellt): 55 gleichzeitige `upload_media_small` mit
  einem `draft`-Schlüssel, alle 55 erfolgreich, 55 Medienzeilen statt 20. Obergrenze ist das Minutenlimit (60), also
  rund 300 MB statt 100 MB je Schlüssel und Tag. Fix: Kontingent synchron reservieren (Zähler oder Protokollzeile in
  derselben Transaktion wie die Prüfung, vor dem ersten `await`), bei Fehlschlag zurücknehmen.
- **[S2] `apps/api/src/mcp/tools.ts:551-577`: `create_collection` ohne jede Obergrenze.** Zählt weder ins Tageslimit
  noch gibt es eine Höchstzahl. Szenario (nachgestellt): nach erschöpftem Tageslimit legt derselbe Schlüssel weiter
  Sammlungen an; mit 60 Aufrufen je Minute sind das bis zu 86 400 am Tag. `list_collections` (tools.ts:362-381) und
  die Sammlungsliste der Verwaltung (`collections.ts`, `.all()` plus `covers` je Sammlung) laden alles ohne Seiten:
  die Verwaltung wird unbenutzbar. Fix: `create_collection` in `checkQuota` aufnehmen oder Höchstzahl Sammlungen.
- **[S3] `apps/api/src/backup-target.ts:163-196` (im Code als "shortcut" vermerkt), `apps/api/src/backup.ts:242-250`:
  SSRF über DNS-Rebinding.** `checkEndpoint` löst den Namen auf, das AWS-SDK löst danach erneut auf; kein Pinning.
  Szenario: Endpunkt `http://rebind.example`, dessen Namensserver erst eine öffentliche, dann `169.254.169.254` oder
  eine Adresse im Docker-Netz liefert. PUT/GET/DELETE gehen dann an die interne Adresse. `POST /settings/backup/test`
  braucht dafür nur die Sitzung (keine Passwortabfrage), 20 Versuche je Minute; die Fehlerkategorie und die Laufzeit
  verraten, ob ein interner Dienst antwortet. Der Pfad ist auf `/<bucket>/<prefix>hysocial-….` festgelegt, es ist also
  im Wesentlichen ein blinder SSRF; relevant vor allem beim gehosteten Betrieb (Betreiber ungleich Besitzer). Nicht
  praktisch nachgestellt; dass das SDK Weiterleitungen nicht folgt, ist ebenfalls nicht nachgestellt. Fix: eigener
  Agent mit `lookup`-Funktion, die die geprüfte Adresse festhält bzw. private Adressen beim Verbinden ablehnt.

### HINWEIS

- [H1] `apps/api/src/mcp/tools.ts:103` (`isAiDraft`): "Entwurf von KI" ist nur `createdVia = ai` und `private`. Ein von
  der KI angelegter Beitrag, den die Besitzerin veröffentlicht und später wieder privat stellt, ist für jeden
  `draft`-Schlüssel wieder änderbar und endgültig löschbar. Gleiches nach Export/Import eines KI-Beitrags mit
  Passwort (wird als `private` importiert, `createdVia` bleibt `ai`). Vorschlag: Entwurfsstatus beim ersten
  Veröffentlichen dauerhaft beenden.
- [H2] `apps/api/src/ops/export.ts:160-165`: Tweets werden ohne `createdVia` exportiert; nach dem Import gelten
  KI-Entwürfe als eigene Tweets (Kennzeichnung und Zähler gehen verloren). Medien tragen das Feld.
- [H3] `apps/api/src/mcp/upload.ts:188-193` gegen `apps/worker/src/cleanup.ts:9`: Die Upload-Adresse gilt 15 Minuten,
  verwaiste Zeilen im Zustand `uploading` zählen aber 24 Stunden zu den 5 offenen Uploads. Nach 5 abgebrochenen
  Starts meldet der Schlüssel bis zu 24 Stunden `too_many_pending` (außer er löscht die Entwürfe selbst).
- [H4] `apps/api/src/mcp/upload.ts:313`: Wird der Entwurf während des laufenden PUT gelöscht (`delete_media`), wirft
  `open` nach dem Strom und die Antwort ist 500 statt 404. Aus dem Code abgeleitet, nicht nachgestellt.
- [H5] `packages/storage/src/objects.ts:23-33, 54-63`: Der S3-Zugriff für den Sicherungslauf hat kein Zeitlimit, und
  `list` folgt `IsTruncated` ohne Obergrenze. Ein hängender oder böswilliger Endpunkt lässt `POST /backup/run` und die
  stündlichen Läufe des Workers hängen bzw. den Speicher wachsen (nur durch die Besitzerin einstellbar).
- [H6] `apps/api/src/backup.ts:187-207, 263-266`: Sicherungen löschen (auch auf S3) und das Ziel auf "Server"
  zurückstellen brauchen keine Passwortabfrage, der Download schon. Eine gestohlene Sitzung kann alle Sicherungen
  entfernen.
- [H7] `apps/api/src/mcp/server.ts:96-112`: Jeder Aufruf (auch Lesen) erzeugt eine Protokollzeile, 90 Tage
  Aufbewahrung. Ein einzelner Schlüssel am Minutenlimit erzeugt rund 86 000 Zeilen am Tag (grob 1 GB in 90 Tagen),
  die in jeder Datenbank-Sicherung landen. Vorschlag: Lesezugriffe nicht oder verdichtet protokollieren.
- [H8] `docs/de/backup.md:74` und `install.sh:96`: "CONFIG_KEY wird in dieser Version nicht verwendet" stimmt seit m5
  nicht mehr (verschlüsselt das S3-Secret; `docs/de/configuration.md:13` und `backup.md:31` sagen es richtig).
- [H9] `apps/web/dist` (Build von 17:57) ist älter als der Commit e53f856 (18:33): Demo, Screenshots und alles, was
  den Build nutzt, zeigen noch die alten Schalter-Regeln. Vor Freigabe und neuen Screenshots neu bauen.

## Geprüft und unauffällig

- MCP: Schlüssel 256 Bit, nur SHA-256 und letzte 4 Zeichen gespeichert; Stufe bei jedem `tools/call`; Besitzerfilter in
  allen Werkzeugen; Upload-PUT nur für den anlegenden Schlüssel, genaue Länge, `wx`, Formatprüfung aus den Bytes,
  Dateiname nur als Titel, Pfade nur aus UUIDs; Origin/Host-Prüfung vor allem anderen; 404 ohne Freigabe; Body wird
  erst nach der Authentifizierung gelesen; Protokoll ohne Inhalte; Anlegen nur nach Passwortabfrage.
  Besucher können keine Texte hinterlegen, die an Agenten gehen (keine Kommentare); `initialize` warnt zusätzlich.
- Sicherungsziel: Secret AES-256-GCM (HKDF aus `CONFIG_KEY`), verlässt den Server nie; gespeichertes Secret nur bei
  unverändertem Endpunkt und Access Key; Fehler nur als Kategorie; `forcePathStyle` (Bucket nie im Hostnamen);
  Adressformen (dezimal, hex, IPv4-mapped, `localhost`, Link-Local, CGNAT) werden abgelehnt.
- Avatar/Titelbild: Format aus den Bytes (kein SVG), 50 Mio. Pixel Grenze, Neukodierung ohne EXIF, Schlüssel aus
  Zufalls-UUID, Auslieferung mit `nosniff` und Sandbox-CSP, Größenlimit nach der Anmeldung.
- Besuchszählung: Salz zufällig je Prozess und Tag, Schlüssel nur im Arbeitsspeicher (höchstens 100 000, 30 Minuten),
  nichts davon in Datenbank oder Logs; kein Cookie wird gesetzt.
- Migrationen 0007 bis 0010: nur neue Tabellen und Spalten mit Standardwerten, kein Datenverlust.
- i18n: 1394 Schlüssel in beiden Sprachen, keine Lücke.
- Schalter (aktuelle CSS-Regeln in den Build eingespielt, 390 und 1280 px, Einstellungen Inhalt/KI-Zugang und Teilen):
  Knopf 52x44, Schiene 32 px, Knopf 28 px bei 8 px, also mittig; Zeilenhöhe wird vom Text bestimmt (68 bis 69 px bei
  zwei Zeilen), kein seitliches Überlaufen.

## Checks

- `pnpm test` → 79 Dateien, 1078 Tests bestanden
- `pnpm typecheck` → ohne Fehler
- `pnpm lint` (eslint, prettier) → ohne Befund
- `pnpm audit --prod` → keine bekannten Schwachstellen
- Wegwerf-Test außerhalb des Repos (Parallel-Uploads, Sammlungen nach Limit) → S1 und S2 bestätigt
- Headless-Messung der Schalter auf Wegwerf-Instanz (Port 4400, danach gestoppt) → unauffällig

VERDICT: FINDINGS
