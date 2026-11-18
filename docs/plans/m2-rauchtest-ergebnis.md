# M2 Rauchtest: Ergebnis (2026-11-19)

Stand: Commit 0917e17, Prüfung über HTTP/curl und Node-Skripte (kein Browser). Prüfer: team-tester.

## Verdikt: FAIL (zwei Warnungen, keine kritischen Befunde)

Punkte 1 bis 8 bestanden (Feeds, Podcast-Feed, oEmbed, Header/Embed, Suche, Sammlungen, Autodiscovery/Sitemap/robots, Löschen), außer:

- **W1** `packages/db/src/search.ts` (`ensureSearchIndex`): Der Start-Check vergleicht nur die Zeilenzahl. Bei gleicher Zahl und falschem Inhalt wird nicht neu aufgebaut (Beleg: Zeile von „Alpha-Öffentlich“ gelöscht, Zeile von „Alpha-Privat“ eingetragen, nach Neustart bleibt die Suche leer). Im normalen Betrieb nicht reproduziert.
- **W2** `apps/api/src/share/oembed.ts:92`: Bilder liefern `type: "photo"` mit iframe-`html`. Nach oEmbed 1.0 rendern Konsumenten `photo` über `url` als Bild. Fix: `type: "rich"`.

Hinweise: H1 `maxwidth`/`maxheight` > 10000 ergibt 400 statt Kürzung. H2 API-JSON-Antworten ohne X-Frame-Options. H3 Feed-Link-Titel roh im Attribut (kein Ausbruch). H4 unlisted-Sammlung: Feed 404 (bewusst, dokumentieren).

## Nicht geprüft
Browser-Punkte (Einbetten in fremder Seite, Autoplay, Konsole), Podcast-App, W3C- und Apple-Validator (online), Caddy und Docker, PUT items mit fremder Medien-ID (nur ein Besitzer), Last über 40 parallele Anfragen.

Belege: Skripte und Logs im Scratchpad der Sitzung (`m2-rauch/`).
