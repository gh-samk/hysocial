# Sicherheits- und Fehlerrunde (Fable), Stand 4fbc9c6

Ergebnis: kein KRITISCH, drei WARNUNG, 17 HINWEIS. Urteil: freigabefähig für v1.0.0 **mit Auflagen** (S1 bis S3 beheben, nachprüfen).

## Warnungen
- **S1** Kontosperre als Denial-of-Service: `auth:acct:<email>` (10 Fehlversuche in 15 min) sperrt Login, Recovery und Re-Auth für den Besitzer auch bei Angriff von fremder IP (`apps/api/src/reauth.ts`, `auth.ts`). Fix: Re-Auth an Sitzung/IP binden, Login je IP+Konto zählen, Recovery-Login vom Konto-Zähler ausnehmen.
- **S2** Wiederherstellungscode-Login stellt ein Konto mit vergessenem Passwort nicht wieder her: Re-Auth verlangt danach das Passwort (`reauth.ts`, `auth.ts`). Fix: Anmeldeart an der Sitzung festhalten, Recovery-Sitzung ≤ 10 min gilt als Re-Auth für Passwort setzen, Passkey hinzufügen, Codes neu.
- **S3** Original eines öffentlichen Beitrags wird mit `Cache-Control: public, max-age=300` an den Besitzer ausgeliefert (`apps/api/src/media/files.ts:70`). Fix: `private, no-store` für `original` und sitzungsbasierte Antworten.

## Hinweise (Auswahl, Entscheidung)
Behoben im selben Zug: H1 S3-ContentType, H2 Passkey UV `required`, H3 Signatur an Passwort-Hash binden, H4 Aufräumfenster `rate-limit.ts`, H5 HSTS in Caddy, H6 `no-store` für Sitzungsantworten, H8 Löschen gegen Worker, H10 Export mit fehlendem Original, H11 Reset-Tokens, H13 Sitemap-Cache, H16 Statistik-Deckel, H17 Scratchpad-Altlast.
Bewusst offen und dokumentiert: H7 gemeinsame Client-IP hinter weiterem Proxy (`trusted_proxies`/Bind an 127.0.0.1 dokumentieren), H9 verwaiste tus-Dateien ohne Zeile, H12 Import übernimmt `visibility: public` (Hinweis), H14 Dateirechte ohne Docker, H15 Lieferkette (Actions per Tag, Image ohne Digest, 2 moderate Dev-Audit-Treffer).

## Geprüft ohne Befund (ausgeführt)
CSRF/Origin, Setup-Token, Enumeration, Sichtbarkeitsmatrix der Datei-Route, Range, Datei-Header, EXIF in Varianten, Unlock, tus, FTS-Injection, oEmbed (kein Abruf der URL), Metriken-Token, interne Zählroute (HMAC), Export/Import (Zip-Slip, Symlink, Prüfsummen, Fremdfelder, Re-Auth vor Body), Backups (0700/0600), XSS-Stichproben in allen Ausgabekontexten, Feeds/Sitemap, Host-Header, Embed, Zählregeln, Logs ohne Geheimnisse, Migrationen bei parallelem Erststart.

## Nicht prüfbar (offen für echte Hardware)
Docker-Build amd64/arm64 (better-sqlite3-Prebuild im Slim-Image), `caddy validate` und Caddy-Verhalten, Installer im Image-Modus, Passkey mit echtem Gerät (inkl. H2), S3-Betrieb, SMTP, Podcast-Validatoren, präparierte Medien gegen die Image-ffmpeg-Version, Browser/Screenreader, Wiederherstellung mit Docker.
