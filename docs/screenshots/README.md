# Screenshots

Erzeugt mit `pnpm demo:screenshots` aus der laufenden Demo-Instanz (siehe [demo/README.md](../../demo/README.md)). Alle Bilder, Videos und Audios der Demo sind KI-generiert und nur für Demozwecke. Zugangsdaten, Passwörter und Wiederherstellungscodes sind in keinem Bild zu sehen; die Bildschirmfotos der Einstellungen zeigen die Seite ohne ausgelöste Codeanzeige. Mobil 390×844, Tablet 820×1180, Desktop 1280×800; Verwaltungsseiten am Desktop und die mobilen Einstellungen als ganze Seite. Die Videos stehen im Standbild (reduzierte Bewegung), der Ton ist nie Teil eines Bildes. Der Gedanke im „+“-Composer ist nur eingetippt, nicht gespeichert.

Generated with `pnpm demo:screenshots` from the running demo instance. All demo media are AI-generated, for demonstration only. No credentials or recovery codes appear in any image. Videos are shown as still frames (reduced motion).

Namensschema: `NN-<ansicht>-<inhalt>.png`, Ansicht = `mobil`, `tablet`, `desktop`.

| Datei                                                                    | Inhalt                                                                         |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| [01-mobil-start.png](01-mobil-start.png)                                 | Mobil: Start-Mosaik mit Filter-Chips, Gedanken zwischen Bildern                |
| [02-mobil-feed.png](02-mobil-feed.png)                                   | Mobil: Feed mit einem Reel (9:16) im Bild                                      |
| [03-mobil-videos.png](03-mobil-videos.png)                               | Mobil: Videos-Feed (16:9-Karten)                                               |
| [04-mobil-bilder.png](04-mobil-bilder.png)                               | Mobil: Bilder-Feed                                                             |
| [05-mobil-podcast.png](05-mobil-podcast.png)                             | Mobil: Podcast-Seite mit Folgenliste und Player (Folge 2 ohne eigenes Cover)   |
| [06-mobil-gedanken.png](06-mobil-gedanken.png)                           | Mobil: Gedanken-Liste                                                          |
| [07-mobil-gedanke.png](07-mobil-gedanke.png)                             | Mobil: Einzelseite eines Gedankens (nahe 200 Zeichen)                          |
| [08-mobil-mehr.png](08-mobil-mehr.png)                                   | Mobil: Mehr (Suche, Bereiche, Darstellung, Anmelden)                           |
| [09-mobil-suche.png](09-mobil-suche.png)                                 | Mobil: Suche mit Treffern                                                      |
| [10-mobil-sammlung.png](10-mobil-sammlung.png)                           | Mobil: Sammlung mit gemischten Typen                                           |
| [11-tablet-start.png](11-tablet-start.png)                               | Tablet: Start                                                                  |
| [12-tablet-feed.png](12-tablet-feed.png)                                 | Tablet: Feed                                                                   |
| [13-desktop-start.png](13-desktop-start.png)                             | Desktop: Start mit Seitenleiste und Spalte „Über“                              |
| [14-desktop-feed.png](14-desktop-feed.png)                               | Desktop: Feed mit Reel und Bedienknöpfen                                       |
| [15-mobil-admin-medien.png](15-mobil-admin-medien.png)                   | Mobil, Verwaltung: Admin-Leiste und Kachel-Medienliste                         |
| [16-mobil-admin-neu.png](16-mobil-admin-neu.png)                         | Mobil, Verwaltung: „+“-Sheet (Foto/Video, Kurzbeitrag, Podcast-Folge)          |
| [17-mobil-admin-gedanke.png](17-mobil-admin-gedanke.png)                 | Mobil, Verwaltung: Gedanken-Composer mit Zeichenzähler                         |
| [18-mobil-admin-einstellungen.png](18-mobil-admin-einstellungen.png)     | Mobil, Verwaltung: Einstellungen (Feed und Gedanken, Farbwelt, Anmeldung)      |
| [19-desktop-admin-medien.png](19-desktop-admin-medien.png)               | Desktop, Verwaltung: Medienliste                                               |
| [20-desktop-admin-einstellungen.png](20-desktop-admin-einstellungen.png) | Desktop, Verwaltung: Einstellungen                                             |
| [21-mobil-dunkel-start.png](21-mobil-dunkel-start.png)                   | Mobil, dunkel: Start                                                           |
| [22-mobil-dunkel-gedanken.png](22-mobil-dunkel-gedanken.png)             | Mobil, dunkel: Gedanken-Liste                                                  |
| [23-mobil-farbwelt-standard.png](23-mobil-farbwelt-standard.png)         | Farbwelt Standard (mobil, Start)                                               |
| [24-mobil-farbwelt-warm.png](24-mobil-farbwelt-warm.png)                 | Farbwelt Warm (mobil, Start)                                                   |
| [25-mobil-farbwelt-kontrast.png](25-mobil-farbwelt-kontrast.png)         | Farbwelt Hoher Kontrast (mobil, Start)                                         |
| [26-desktop-login.png](26-desktop-login.png)                             | Desktop: Anmeldung (Passkey, Passwort, Wiederherstellungscode)                 |
| [27-desktop-admin-uebersicht.png](27-desktop-admin-uebersicht.png)       | Desktop, Verwaltung: Übersicht mit anonymer Statistik (Demo-Zähler)            |
| [28-desktop-admin-daten.png](28-desktop-admin-daten.png)                 | Desktop, Verwaltung: Export, Import, Sicherungen                               |
| [29-desktop-admin-teilen.png](29-desktop-admin-teilen.png)               | Desktop, Verwaltung: Teilen (Show-Daten, Cover, Einbettungsrichtlinie, Feeds)  |

Einzelne Bilder neu erzeugen: `pnpm demo:screenshots <Namensteil>`, zum Beispiel `pnpm demo:screenshots 05-mobil`.
