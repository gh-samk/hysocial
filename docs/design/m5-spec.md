# M5: Überarbeitete Gestaltung (Design-Spezifikation)

Status: Entwurf zur Freigabe durch Samuel (Stand 2026-11-25). Es gibt noch keinen Produktivcode; alles Verbindliche steht in dieser Datei, in `m5-tokens.css` (ersetzt `m4-tokens.css` und nach Freigabe `apps/web/src/styles/tokens.css`), in den neuen Schlüsseln in `copy.de.json` und `copy.en.json` und im klickbaren Prototyp `prototype-m5/`. Der Prototyp ist die Anschauung für Abstände, Zustände und Verhalten; bei Widerspruch gilt diese Datei. Was hier nicht geändert wird, gilt aus `m4-spec.md` unverändert weiter (Feed-Verhalten Abschnitt 7, Barrierefreiheit Abschnitt 8, Tempo-Regeln 6.15, Sheet-Regeln 6.14 bis auf Radien, Podcast-Player-Logik 6.9).

Ansehen: `http://localhost:4310/docs/design/prototype-m5/index.html` (Übersicht aller 47 Ansichten mit Sprung zu jeder, Gerät Mobil 390 / Tablet 820 / Desktop 1280, Hell/Dunkel, DE/EN, Angemeldet/Besucher). Nur die App: `.../prototype-m5/app.html?theme=dark&lang=de&owner=1#/feed/reel`.

Design Read: Betriebsoberfläche für eine einzelne Inhaberin (Verwaltung, Modus Operate) und ruhige Medienansicht für Besucher (Modus Experience), kühles Off-White und Off-Black mit genau einem Akzent (Petrol), scharfes 4/8-Raster, kaum Rundungen, Tabler-Symbole statt Textlinks. Regler: Variance 3, Motion 3, Density 4 (Dashboard 5).

Abweichungen von Skill-Empfehlungen (Projekt gewinnt, je eine Zeile):

| Skill-Vorschlag | Entscheidung |
|---|---|
| `ui-ux-pro-max --design-system`: Rose-Palette, Fira-Webfonts, "Data-Dense Dashboard" | Petrol-Palette und Systemschrift aus m4 bleiben (DSGVO, ein Akzent); nur die Idee "KPI-Kacheln im Raster" ist übernommen, Dichte bleibt mittel |
| `design-taste-frontend`: Skill ist für Landingpages, nicht für Verwaltungen | Für die Verwaltung gilt `impeccable` Modus Operate (Lesbarkeit, Wiedererkennung vor Ausdruck); aus design-taste übernommen sind Shape-Lock (eine Radienregel), Button-Kontrast, keine Fake-Zahlen, keine Eyebrow-Deko |
| `ux-laws` Hick "wenig Optionen" gegen vollständige Verwaltung | acht Ziele, gruppiert in drei Blöcke (Inhalt, Veröffentlichen, System), mobil nur fünf Plätze plus "Mehr" |
| `emil-design-eng`: Sheets mit Wischgeste | Griff und Wischen bleiben wie m4 (Zusatz), Schließen-Button ist Pflicht; im Prototyp nur Schließen, Scrim, Escape |

## 0. Änderungsrunde 2 (2026-11-26, hat Vorrang vor Abschnitt 1 bis 16)

Radius ist jetzt in `m5-tokens.css` `--radius-sm` und `--radius-md` je 8 px (Vorgabe Samuel); Medien bleiben 0. Wo Abschnitt 1 bis 16 (Runde 1) etwas anderes sagt (4-px-Radien, Mosaik, Konto-Menü mit Sprache und Theme, Suche in der Kopfzeile, "Feed" als Navigationspunkt, Aside mit Sammlungen und Über, Linien, Fußtext in der Navigation, Zahlen in 12), gilt dieser Abschnitt. Die Prototyp-Messwerte in Abschnitt 12 sind durch 0.7 ersetzt.

### 0.1 Änderungen im Überblick

| # | Wunsch | Umsetzung |
|---|---|---|
| 1 | Sprache und Theme nur in Einstellungen | Weder Kopfzeile noch Konto-Menü haben Schalter. Verwaltung: Einstellungen, Reiter "Darstellung" (Panel "Dieser Browser": Segment `DE \| EN` und Segment Sonne/Mond/System). Besucher und Inhaberin: "Mehr", Block "Darstellung". Konto-Menü angemeldet: Verwaltung, Einstellungen, Abmelden (im Mockup ist der Eintrag "Neu erstellen" im Menü entfernt, "Neu erstellen" steht in Navigation und "+"); Besucher: "Darstellung und Sprache" (Link zu "Mehr") und Anmelden |
| 2 | Startseite ohne Mosaik | Start mit Filter "Alles" zeigt Kategorien als Abschnitte untereinander, je Abschnitt die neuesten vier Einträge nebeneinander (0.3). Anderer Filter = diese Kategorie als Feed untereinander |
| 3 | Bildgrößen | Formeln und Messwerte in 0.4 |
| 4 | "Gedanken" heißt "Tweets" | Alle Werte in `copy.de.json` und `copy.en.json` (Navigation, Filter, Titel, Composer, Verwaltung, Hinweise); Schlüsselnamen bleiben (`notes.*`, `composer.*`). Neben dem Datum steht die Uhrzeit: DE `25.11.2026, 14:32`, EN `11/25/2026, 2:32 PM` (Feed, Liste, Einzelseite) |
| 5 | Runder Avatar | Nur Avatare (Profilkopf, Mini-Profil, Tweet-Kopf, Konto-Knopf und -Menü): `--radius-avatar` 9999 px. Alles andere Medien 0 |
| 6 | Keine grauen Trennlinien | Kopfzeilen-Unterkante, Navigations-Rand rechts, Spaltenrand links der rechten Spalte, Linie über der Tab-Leiste und Filterleisten-Linie entfallen. Trennung nur durch Fläche: öffentlich Chrome (Kopfzeile, Navigation, Spalte, Tab-Leiste) `--bg`, Inhaltsfläche `--surface`; Verwaltung umgekehrt (Chrome `--surface`, Inhaltsfläche `--bg`, damit Panels mit Rand sich abheben). Linien zwischen Beiträgen und innerhalb von Boxen bleiben |
| 7 | Suche rechts | 0.2 |
| 8 | Profil oben | 0.2 |
| 9 | Filterleiste | ab 1024 über die volle Spaltenbreite (640) mit Symbol und Wort, darunter Symbole, Wort nur beim aktiven Filter |
| 10 | Info ohne Untertitel bei Fotos | Untertitel-Hinweis (`stream.noCaptions`) nur im Info-Sheet von Video und Reel. Geprüft: Info-Sheets von Bild, Podcast und Tweet enthalten ihn nicht; Verwaltung zeigt ihn nirgends |
| 11 | Vollbild, Einbetten | 0.2 |
| 12 | Tag-Pills rechts | 0.2 |
| 13 | Fußtext | `home.footerNote`: "HySocial. Mein Content ohne Likes, Follower, Kommentare und Algorithmus." (EN: "HySocial. My content without likes, followers, comments, or algorithms."). Desktop: unten in der rechten Spalte; Tablet und Mobil: am Ende von Start und Tweets; links unten in der Navigation entfällt |
| 14 | Anmeldung mittig | 0.5 |

### 0.2 Entscheidungen

- **Start gegen Feed (Navigation).** "Feed" ist kein eigener Navigationspunkt mehr. Begründung: Mit der Übersicht aus Kategorie-Reihen und dem Filter ist Start der einzige Einstieg in alle Beiträge; ein zweiter Punkt "Feed" zeigte denselben Inhalt (Jakob: ein Ort je Sache, Hick: weniger Ziele). Navigation: Start, Tweets, Mehr (mobil 3 Plätze, ab 1024 zusätzlich "Verwaltung" für die Inhaberin). Start = Profilkopf + Filterleiste + Inhalt; Filter "Alles" = Übersicht, jeder andere Filter = Feed untereinander (Reels als Snap-Folien). Reels und Videos im Vollbild laufen also über den Filter und über "Alle" in den Reihen; die Routen `/feed`, `/reels`, `/videos`, `/images` bleiben als Direktlinks erhalten und rendern Start mit dem passenden Filter. Tweets bleibt eigener Punkt (Schreiben, Liste, eigene Seite).
- **Suche (Punkt 7).** Ab 1200 sitzt das Suchfeld oben in der rechten Spalte (Lupe im Feld, Platzhalter "Suchen", `/` als Hinweis, Enter sendet, kein Button; Taste `/` fokussiert es). Die Kopfzeile hat dort kein Suchfeld mehr. Unter 1200 gibt es keine rechte Spalte; die Lupe bleibt als Icon-Button in der Kopfzeile links vom Konto und öffnet das Vollbild-Overlay (Tablet und Mobil gleich). Begründung: Die Lupe ist auf jeder Seite ohne Umweg erreichbar (Jakob, Fitts), ein Platz in "Mehr" wäre ein Klick mehr und Suche gehört nicht in eine Restekiste. Aside ab 1200: Suche, Tags als Pills, Fußtext unten (Über entfällt, die Bio steht im Profil; Sammlungen stehen im Profil).
- **Profil (Punkt 8).** Auf Start und Tweets steht oben der Profilkopf: Avatar rund (72, ab 768 96), Name (24, fett), Bio (3 Zeilen mobil, 4 ab 768, Ellipse), zwei Links mit Symbol (Website `world`, Kontakt `mail`; Akzentfarbe, nicht unterstrichen), darunter die Sammlungen wie Instagram-Highlights: quadratische Cover 88 x 88 ohne Rundung (Medien eckig, nur der Avatar ist rund), Titel einzeilig darunter (13 px, Ellipse), waagerecht scrollbar, linksbündig auf der Spaltenkante. Höhe sparen: der Kopf scrollt mit dem Inhalt weg, in der Kopfzeile erscheint dann eine Mini-Zeile (Avatar 32 + Name) an der Spaltenkante (Mobil ersetzt sie die Marke), die Filterleiste klebt am oberen Rand des Scrollbereichs. Dadurch kostet das Profil im Lesezustand 0 zusätzliche Höhe. Es ist auf Start (alle Filter) und Tweets identisch und unverändert beim Wechsel. Der Profilkopf ist kein Snap-Ziel außer im Reel-Filter (damit man dort zum Kopf zurückkommt).
- **Einbetten und Vollbild (Punkt 11).** Vollbild-Knopf (`maximize`, im Vollbild `minimize`) als vierter Knopf der Player-Leiste bei Video und Reel (Fullscreen API auf der Bühne; Esc beendet nativ). Einbetten: Button "Einbetten" (Symbol `code`) im Teilen-Sheet, nicht in der Aktionszeile (die Reihenfolge Bearbeiten, Info, Teilen bleibt fest, P3). Dialog: Größe (Klein, Mittel, Groß), `iframe`-Code (schreibgeschützt) mit "Code kopieren", Vorschau im Seitenverhältnis mit Pixelmaßen, Hinweis, dass Beiträge mit Passwort und private Beiträge nicht einbettbar sind und dass fremde Websites nur einbetten dürfen, wenn sie unter "Teilen und Feeds" erlaubt sind. Für nicht öffentliche Beiträge ist der Button deaktiviert mit Kurzhinweis. Entscheidung: einbettbar sind Videos (16:9: 480 x 270, 640 x 360, 800 x 450), Reels (9:16: 270 x 480, 360 x 640, 450 x 800), Bilder (Seitenverhältnis des Bildes, 480/640/800 breit) und Podcast-Folgen als Audio-Player (Breite 480/640/800, Höhe 152). Tweets sind nicht einbettbar (Text, kein Medium, Link teilen genügt).
- **Pills und Tags (Punkt 12).** `--radius-pill` 9999 px für alle Pills (Status, Sichtbarkeit, Dauer-Label) und Tags (Hashtags, Tag-Pills in der rechten Spalte). Rechte Spalte: Pill 32 hoch, Hintergrund `--surface` (hell fast weiß, dunkel abgesetzt heller als die Spalte), 1 px Kontur `color-mix(--text 20 %)`, Text `--accent` (Kontrast 7,1 hell, 8,1 dunkel, AA); Trefferfläche 44 hoch per `::after`. Runde Pills sind nur Pills und Avatare; Buttons, Segmente und Eingaben bleiben bei 8 px.

### 0.3 Start "Alles": Kategorie-Reihen

- Abschnitte in fester Reihenfolge: Bilder, Reels, Videos, Podcasts, Tweets. Jeder Abschnitt: Überschrift 19 px mit Kategorie-Symbol links, rechts "Alle" mit Pfeil (Akzent, 44 hoch, öffnet den Filter dieser Kategorie als Feed, `aria-label` "Alle Bilder ansehen").
- Je Reihe die neuesten 4 Einträge (Tweets: Textkarte). Spalten: Desktop (ab 1024) 4, Tablet 3 (der vierte entfällt), Mobil 2 sichtbar plus ein Stück der nächsten, die Reihe ist waagerecht wischbar (Scroll-Snap `x mandatory`, Rand-Padding gleich Gutter, kein Auto-Scroll). Entscheidung Mobil: wischbare Reihe statt 2 x 2, damit der Abschnitt eine Zeile hoch bleibt und alle fünf Kategorien ohne langes Scrollen sichtbar sind (weniger Reize, gleiches Raster); 4 Spalten passen mobil nicht (Karte unter 80 px).
- Kartenbreite aus dem Raster: (Spaltenbreite minus Fugen 12) geteilt durch Anzahl: Desktop 151, Tablet 205, Mobil 173. Formate strikt, Höhe je Reihe einheitlich: Reel 9:16 (151 x 268 bzw. 205 x 364), Video 16:9 (151 x 85), Bild und Podcast 1:1 (Bild mit `object-fit: contain` in der quadratischen Zelle: keine Beschneidung, jedes Seitenverhältnis bleibt vollständig sichtbar; Entscheidung gegen `cover`, weil Zuschnitt Bilder verfälscht), Tweet als Textkarte 1:1 (Rand, 8 px Radius, 5 Zeilen). Medien 0 Radius, kein Autoplay, keine Dauer-Labels (Reize gering). Unter jeder Karte eine zweizeilige Beschriftung (13 px, gedämpft; Tweet: Datum mit Uhrzeit), Karte öffnet den Beitrag (Bild: Einzelseite, Reel und Video: Feed an dieser Stelle, Podcast: Podcast-Seite, Tweet: Einzelseite).
- Demo-Daten haben 3 Reels, 2 Videos, 2 Podcasts: diese Reihen sind kürzer (Format und Höhe bleiben je Reihe einheitlich).

### 0.4 Bildformate

Seitenverhältnisse: 3:2, 4:3, 5:4, 16:9, 9:16, 1:1. Jedes Bild steht linksbündig auf der Spaltenachse, in einer Box mit seinem Seitenverhältnis (`aspect-ratio`, nichts wird beschnitten; im Prototyp sind die Demo-Bilder auf das Zielverhältnis zugeschnitten, weil alle Dateien 4:3 sind), 0 Radius.

- **Desktop (ab 768):** Höhe höchstens `--img-max-h` 306 px (19,125 rem) bei Quer- und Quadratformaten, `--img-max-h-p` 480 px (30 rem) bei Hochformat (9:16 wird 270 x 480; 306 px Höhe wären 172 px breit, zu klein für ein Hochformat, 480 liegt im 8er-Raster). Breite = Höhe x Seitenverhältnis, höchstens die Spaltenbreite: `width: min(100%, calc(var(--hmax) * var(--ar)))`, Höhe `auto` per `aspect-ratio`.
- **Smartphone (bis 767):** Ein Beitrag (24 oben, Bild, 12, Titel höchstens 2 Zeilen, Beschreibung höchstens 2 Zeilen, Tags in einer Zeile, Aktionszeile 48, 8 unten) muss auf einen Bildschirm passen. `--img-fit = max(10rem, 100dvh - Kopfzeile 56 - Tab-Leiste 56 - Safe-Area - Filterleiste 60 - 240 px)` (240 px = Beitrags-Rest); `--hmax` ist mobil gleich `--img-fit` für alle Formate. Breite wie oben, höchstens 358. Die Texte sind mobil geklammert (2 Zeilen, Tags einzeilig; der Rest steht im Info-Sheet), sonst ließe sich die Passform nicht garantieren.
- Gilt in Feed, Einzelansicht (`/p/<id>`) und Filter "Bilder".

Messwerte (Prototyp, Einzelansicht, Bildgröße in Pixeln; Beitrag = Höhe des ganzen Beitrags, Platz = Bildschirm minus Kopf- und Tab-Leiste):

| Format | 1280 x 800 (Bild, linke Kante x) | 390 x 844 (Bild, Beitrag von Platz) | 360 x 640 (Bild, Beitrag von Platz) |
|---|---|---|---|
| 3:2 | 459 x 306, x 296 | 358 x 239, 453 von 732 | 328 x 219, 433 von 528 |
| 4:3 | 408 x 306, x 296 | 358 x 269, 483 von 732 | 304 x 228, 443 von 528 |
| 5:4 | 383 x 306, x 296 | 358 x 286, 479 von 732 | 285 x 228, 420 von 528 |
| 16:9 | 544 x 306, x 296 | 358 x 201, 416 von 732 | 328 x 184, 399 von 528 |
| 9:16 | 270 x 480, x 296 | 243 x 432, 647 von 732 | 128 x 228, 443 von 528 |
| 1:1 | 306 x 306, x 296 | 358 x 358, 550 von 732 | 228 x 228, 420 von 528 |

Alle Beiträge passen mobil in den Bildschirm (größter: 9:16 mit 647 von 732 bzw. 443 von 528), Desktop-Höhe nie über 306 (Hochformat 480). Im Bilder-Filter (Feed) liegen alle sechs Beiträge auch unter der klebenden Filterleiste im Bildschirm (390 x 844: höchstens 647 von 672, 360 x 640: höchstens 443 von 468). Textkante und Bildkante: gleich (x 296 bzw. 16). Die Start-Reihe "Bilder" zeigt 3:2, 9:16, 1:1 und 16:9 (neueste vier); 4:3 und 5:4 stehen im Bilder-Feed.

### 0.5 Anmeldung und weitere Auth-Ansichten

Alle Auth-Ansichten (Anmeldung, Wiederherstellung, Passwort zurücksetzen, Einrichtung) nutzen dieselbe Struktur: Karte 400 breit (mobil Viewport minus 2 x 16), horizontal und vertikal im Viewport mittig, Kopfzeile nur mit Marke (im Prototyp ausgeblendet, wenn die Höhe unter 720 liegt, damit sie die Karte nicht berührt). Aufbau: Titel und Einleitung, Meldungsplatz, Felder (Beschriftung, Eingabe, Hilfe- oder Fehlerzeile von fest 24 px), Aktionen (Primärknopf, Zweitknopf), Links. 8-px-Raster, Abstände 8 und 16, Innenabstand 24.

Fehlerzustand ohne Sprung: In der Anmeldung ist der Meldungsplatz immer reserviert (96 px, drei Zeilen), die Fehlermeldung füllt ihn; das Passwortfeld zeigt seine Fehlerzeile in der reservierten Hilfezeile. Normal und Fehler haben deshalb dieselbe Kartenhöhe (630 px) und dieselben Elementpositionen. Die Fehlertexte sind kurz (zwei Zeilen). Buttons dürfen in der Karte umbrechen (kein Überlaufen auf 360 px).

### 0.6 Weitere geänderte Regeln

- **Radien:** Medien 0; Avatar und Pills 9999 (Ausnahmen, 0.2); Elemente (Buttons, Icon-Buttons, Eingaben, Segmente, Menüzeilen, Tabs) 8; Boxen (Karten, Panels, Menüs, Sheets, Dialoge, Tooltips, Toast, Hinweise, Textkarten) 8. Veraltet: `--radius-lg`, `--radius-xl`, `--radius-full` (je 8, nicht verwenden). In 4 (Radienregel) sind die Zahlen 2 und 4 durch 8 ersetzt.
- **Tokens:** neu `--radius-pill`, `--radius-avatar`, `--img-max-h`, `--img-max-h-p`, `--img-fit`; `--filterbar-h` 60; Mosaik-Tokens entfallen (`--mosaic-*`). Test `tokens-contrast.test.ts` gegen die Datei: 183 von 183 grün.
- **Shell:** Kopfzeile enthält links nur die Mini-Zeile (Start, Tweets nach dem Scrollen) bzw. den Kontext (Verwaltung) und rechts Lupe (unter 1200) und Konto. Rechte Spalte ab 1200. Platz für den Fußtext unten rechts.
- **Positionsregeln:** P2 gilt für Bilder in der Größenform aus 0.4 (die Box ist höchstens spaltenbreit, linksbündig), P3 zeigt Datum und Uhrzeit, P8 bleibt, P9 lautet jetzt: Das Suchfeld sitzt oben in der rechten Spalte; die Kopfzeilen-Suche entfällt. P1 (Textkante x0) schließt Profilkopf, Reihen-Überschriften, Karten, Filterleiste und Tweet-Kopf ein.
- **Mosaik:** entfällt vollständig (auch in Sammlungs-Detail: dort stehen die Beiträge als Feed untereinander).

### 0.7 Messprotokoll Runde 2 (Chromium, ein Fenster, danach geschlossen)

- 44 Routen und Overlays, je 390 x 844, 820 x 1100, 1280 x 800, Hell und Dunkel, DE (EN auf 13 Kernrouten): 0 Konsolenfehler, 0 horizontale Überläufe, 0 fehlende Symbole, 0 rohe Schlüssel, kein Radius über 8 px außer Avatar und Pills (9999).
- Radien nach Klasse (`getComputedStyle`, alle gemessenen Seiten): Medien (`img`, `video`, Kartenmedien, Bühne, Vorschau, Cover, Bildbox, Highlight-Cover) 0; Avatare 9999; Pills und Tags 9999; Buttons, Icon-Buttons, Eingaben, Segmente, Menüzeilen 8 (Tab-Leisten-Einträge und innere Segmentknöpfe 0); Boxen 8.
- Ausrichtung: rechte Kante des Teilen-Knopfs 382 / 778 / 944 px (390 / 820 / 1280) in Tweets, Bilder-, Video-, Tweet-Filter; vertikal in der Aktionszeile immer 2 px; linke Textkante 16 / 130 / 296; Breite von Medium, Text, Zeilenkopf, Aktionszeile 358 / 640 / 640. Podcast-Karte: Text neben dem Cover bei +112 (P6).
- Start "Alles": 5 Abschnitte; Desktop 4 Karten je Reihe (Reihenhöhe einheitlich je Reihe: Bilder 194, Reels 312 im Test bei 3 Reels, Videos 128 bei 2 Videos, Podcasts 194, Tweets 194 jeweils in einem Wert), Tablet 3 sichtbar, Mobil 2 sichtbar (plus Anschnitt). Filterleiste Desktop 640 px breit mit Wörtern. Filterleiste klebt (Abstand zum Scrollbereich oben 0), Mini-Profil erscheint beim Scrollen.
- Anmeldung, Karte gegen Viewport (Abweichung in Pixel, x und y; Hell und Dunkel gleich): Anmeldung und Anmeldung Fehler: 0,00 / 0,00 bei 390 x 844, 360 x 640, 820 x 1100, 1280 x 800, Karte 358 / 328 / 400 / 400 breit und in beiden Zuständen gleich hoch (630 px); Wiederherstellung, Passwort zurücksetzen, Einrichtung: 0,00 / 0,00 bei allen vier Größen. Größte Abweichung aller Ansichten 0,00 px (Soll höchstens 1 px).
- Funktionsproben (alle bestanden außer Hinweis): Kopfzeile ohne Suche, Sprache, Theme; Konto-Menü ohne Sprache und Darstellung; Suche rechts per Enter; Reel-Filter; Vollbild startet und endet über den Knopf (Esc ist native Browserfunktion, im Headless-Modus nicht prüfbar); Teilen-Sheet hat Einbetten; Embed-Code 640 x 360, Größe Groß 800 x 450, Reel 450 x 800, Podcast Höhe 152; Info-Sheet Foto ohne, Video mit Untertitel-Hinweis; "Mehr" und Einstellungen schalten Hell/Dunkel und Sprache; Zeit am Post DE und EN; Tag-Pills und Avatar rund.

### 0.9 Verwaltung: Tweets (Liste und Modal)

`/admin/notes` zeigt die Liste als Tabelle über die volle Breite wie die Beitragsliste: Spalten Text (zwei Zeilen, Ellipse), Datum mit Uhrzeit, Sichtbarkeit (Pill), Aktionen rechts in vier festen Icon-Plätzen (Bearbeiten, Ansehen, Link kopieren, Löschen). Unter 1024 dieselbe Kartenliste wie bei Beiträgen. Das Formular steht nicht mehr daneben: "Neuer Tweet" (Titelzeile) und "Bearbeiten" (Zeile) öffnen es als Modal (vorhandenes Sheet-Muster): Desktop und Tablet zentrierter Dialog 448 mit Scrim, Esc und Schließen-Symbol, Fokus in das Textfeld und nach dem Schließen zurück auf den Auslöser; mobil Boden-Sheet mit Griff, Wischen am Griff nach unten schließt (Schwelle 96 px oder 0,5 px/ms, sonst federt es zurück), `90dvh` und `overscroll-behavior: contain` gegen die Bildschirmtastatur. Inhalt: Textfeld mit Zähler `x / 200` (Warnung ab 180, Fehler über 200), Sichtbarkeit (Segment), "Veröffentlichen" bzw. "Speichern" (gesperrt bei leer oder zu lang). Dasselbe Sheet öffnet auf der öffentlichen Seite ("Was beschäftigt dich?") und über `?open=compose`; Bearbeiten füllt Text, Sichtbarkeit und Zähler vor.

### 0.10 Verwaltung: Speicherort der Sicherungen

Im Panel "Sicherungen" (Daten) steht oberhalb der Tabelle die Karte "Speicherort": Segment "Dieser Server" (Standard, Hinweis auf denselben Datenträger) und "S3-Speicher". Nur bei S3 erscheinen die Felder Endpunkt, Region, Bucket, Pfad-Präfix (optional), Access Key und Secret (Passwortfeld; nach dem Speichern nur noch "Gespeichert" mit "Ändern", der Wert steht nie im DOM), dazu "Verbindung testen". Zustände: ungespeichert (Pill "Ungespeichert"), testet (Hinweis, Knopf `aria-busy`), ok (grüner Hinweis mit Haken), Fehler (roter Hinweis "Zugriff verweigert ..." mit Warnsymbol); jede Eingabe setzt den Test zurück, "Speicherort speichern" ist bei S3 erst nach erfolgreichem Test aktiv. Hinweise: Secret wird nie wieder angezeigt, Zugangsdaten verschlüsselt gespeichert, Sicherungen enthalten alle Daten (Verschlüsselung beim Anbieter einschalten), ein Wechsel verschiebt vorhandene Sicherungen nicht (mit Sprunglink zur Liste). Tabelle und Kartenliste haben die Spalte bzw. Pill "Ort" (Server oder S3) und Download und Löschen als Icon-Knöpfe. Ansehen mit `?bk=s3|ok|error|saved`.

Umsetzungshinweis: Die Ziel-Einstellung braucht Datenmodell (Ziel, Endpunkt, Region, Bucket, Präfix, Access Key, Secret verschlüsselt), eine API (lesen ohne Secret, speichern, Verbindung testen) und die Anbindung des Backup-Workers an den vorhandenen S3-Treiber; jede Sicherung merkt sich ihren Ort.

### 0.11 Einstellungen: Inhaltsarten

Reiter "Instanz": Gruppe "Inhaltsarten" mit je einem Schalter für Bilder, Reels, Videos, Podcasts und Tweets (Symbol, Titel, eine Hilfezeile), getrennt von "Wiedergabe" (Autoplay) und "Statistik" (Zählen). "Tweets anzeigen" ist in diese Gruppe eingegliedert. Ausgeschaltet blendet die Art aus Navigation (Tweets), Filterleiste, Start-Reihen, Feed, Suche, "Mehr" und Routen aus (Seite mit Hinweis "... sind abgeschaltet"); die Daten bleiben. Der letzte eingeschaltete Schalter ist gesperrt und nennt den Grund. Die Inhaberin sieht auf Start einen Hinweis mit Link zu den Einstellungen. Prototyp: `S.types`, Demo `?off=podcast,note`.

### 0.12 Verwaltung: Statistik nach Medienart

Neben dem Zeitraum-Segment (7, 30, 90 Tage) steht ein Medienart-Filter (Alle, Bilder, Reels, Videos, Podcasts, Tweets); abgeschaltete Arten fehlen. Er wirkt auf beide Diagramme und die Rangliste. Bilder und Tweets haben keine Wiedergaben (Diagramm ersetzt durch Hinweis). Das Panel "Nach Medienart" listet je Art Symbol, Name, Aufrufe, Wiedergaben und Balken; die Zeile ist ein Schalter (`aria-pressed`) und setzt den Filter. Beschriftung ehrlich: "Aufrufe (eindeutige Besuche)" und "Wiedergaben (eindeutige Besuche)"; Panel "Was gezählt wird": derselbe Besucher zählt innerhalb von 30 Minuten einmal je Beitrag, keine Cookies, keine gespeicherte Kennung, nur ein flüchtiger Tagesschlüssel im Arbeitsspeicher. Alle Zahlen im Prototyp sind erfunden.

### 0.13 Passwort setzen (Einstellungen, Einrichtung, Passwort-Reset)

Ein Baustein für alle drei: "Neues Passwort" mit Stärke-Anzeige (4 Balken, Wort und Symbol, `role="status"`, `aria-live="polite"`: Zu kurz unter 12 Zeichen, Schwach bei einer Zeichenklasse, Okay, Stark ab 16 Zeichen und drei Klassen oder 14 und vier). Die Stärke ist nur ein Hinweis; die einzige Regel bleibt Mindestlänge 12. Farbe trägt nie allein (Symbol `circle-x`, `alert-triangle`, `circle-check`, `shield-check` plus Text). "Neues Passwort wiederholen" gleicht live ab: "Stimmt überein" (Haken, Erfolgsfarbe) oder "Stimmt nicht überein" (Warnsymbol, Fehlerfarbe), ebenfalls `aria-live`. Der Speichern-Button ist gesperrt, bis mindestens 12 Zeichen und Übereinstimmung vorliegen. Jedes Feld hat ein Augen-Symbol (Tooltip, `aria-pressed`, wechselt Text und Symbol). Beide Felder stehen ab 768 nebeneinander, oben ausgerichtet; in Auth-Karten untereinander. Ansehen: `?pw=short|weak|ok|strong|mismatch|match` auf `#/admin/settings?tab=security`, `#/setup?step=2`, `#/reset?state=new`.

### 0.14 Messprotokoll der späteren Änderungen

Chromium, 390 / 820 / 1280, Hell und Dunkel: keine Konsolenfehler, keine Überläufe. Tweets-Verwaltung: Tabelle ab 1024, Dialog mittig (0 px Abweichung, 448 breit), Boden-Sheet mobil (Unterkante 0), Esc gibt den Fokus zurück, Wischen schließt. Sicherungs-Speicherort: alle Zustände der Karte, kein Secret im DOM. Inhaltsarten: 5 Schalter, letzter gesperrt, Start, Filter, Navigation, "Mehr" und Routen reagieren. Statistik: Filter ändert Summe (Alle 2636, Reels 670), Zeilen-Klick setzt den Filter. Passwort: sechs Stärke- und Abgleich-Zustände, Felder gleich hoch ausgerichtet bei 820 und 1280, Button-Sperre geprüft. Textkeys: 1182 je Sprache, DE und EN synchron.

### 0.15 Titelbild für Videos und Reels

Videos (16:9) und Reels (9:16) können ein eigenes Titelbild bekommen. Ist keines gesetzt, bleibt es das automatische Bild aus dem Video (Worker, Variante "poster").

- **Wo:** Beitrag bearbeiten (`/admin/media/<id>`), Panel "Titelbild" zwischen "Angaben" und "Sichtbarkeit", nur bei Video und Reel; Upload-Warteschlange: fertige Videos haben das Icon "Titelbild festlegen" (Sprung zum Panel).
- **Aufbau (mobil zuerst):** Titel mit Zustands-Pill ("Automatisch" oder "Eigenes Bild"), Erklärung, Vorschau in hartem Format (Video 16:9 bis 448 breit, Reel 9:16 bis 176 breit, `object-fit: cover`, 0 Radius, kein Rand), drei Icon-Buttons mit Tooltip und `aria-label`: Bild hochladen, Bild aus Video wählen, Automatisch (zurücksetzen; gesperrt, solange automatisch). Darunter Hilfetext (JPG, PNG oder WebP, höchstens 5 MB, mindestens 640 Pixel breit bei Video und 360 bei Reel; Format und Zuschnitt) und der Bereich "So erscheint es": vier kleine Vorschauen (Feed, Startseite, Suche 1:1, Link-Vorschau 1,91:1).
- **Bild aus Video wählen:** Sheet bzw. Dialog (vorhandenes Muster) mit Video-Vorschau im Zielformat, Schieberegler "Position im Video" (Zeit als `aria-valuetext`, 44 px hoch, Tastatur per Pfeil) und "Dieses Bild übernehmen" (Bild wird auf das Zielformat zugeschnitten und gespeichert).
- **Zustände:** automatisch, eigenes Bild, lädt (Überlagerung mit Text, `role="status"`), Fehler mit Hinweisblock (falsches Format, zu groß, zu klein; `role="alert"`), Seitenverhältnis weicht ab (Warnhinweis mit erkanntem Format, mittiger Zuschnitt, nichts wird gestreckt). Der Prototyp prüft hochgeladene Dateien wirklich (Typ, Größe, Breite, Seitenverhältnis); Ansehen per `?poster=auto|custom|loading|errformat|errbig|errsmall|ratio`.
- **Wirkung (im Prototyp sichtbar):** Das Titelbild ist das `poster` der Video-Bühne im Feed (vor dem Abspielen), die Karte in den Start-Reihen, das Cover in Sammlungen und Highlights, das Vorschaubild in der Suche und in der Verwaltungsliste sowie die Link-Vorschau (Open Graph) im Teilen-Sheet.
- **Umsetzungshinweis:** neuer Endpunkt zum Hochladen und Zurücksetzen des Titelbilds (z. B. `PUT /api/media/<id>/poster` mit Multipart, `DELETE` setzt zurück), Validierung serverseitig (Typ per Magic Bytes, 5 MB, Mindestbreite); Verarbeitung mit sharp zu den vorhandenen Varianten `poster` und `thumb` (Zuschnitt `cover`, mittig, im Zielformat); Datenmodell merkt `posterSource` (`auto` oder `custom`); der Worker darf ein eigenes Titelbild bei Retry und Neuverarbeitung nicht überschreiben und erzeugt es nur bei `auto`; Export und Import nehmen das eigene Titelbild als Datei mit (Manifest-Feld); beim Löschen des Beitrags werden die Dateien mit entfernt; der Open-Graph-Pfad (`og:image`) nutzt die `thumb`-Variante. Podcast-Cover bleibt unverändert (aus der Audiodatei bzw. Podcast-Cover).

### 0.16 KI-Zugang (MCP) und KI-Entwürfe

HySocial ist von Anfang an MCP-fähig, aber nur nach ausdrücklicher Freigabe durch die Inhaberin. Einstellungen, Reiter "KI-Zugang" (`/admin/settings?tab=ai`), Ansehen per `&ai=off|empty|on|newkey|created|revoked|rate`.

- **Hauptschalter** "KI-Zugang erlauben" (Apple-Stil, Standard aus) mit Erklärung in einfacher Sprache (was ein Agent darf, nichts geht ohne Schlüssel, jederzeit widerrufbar). Aus: Adresse antwortet nicht, alle Schlüssel gesperrt; angezeigt werden nur Schalter und "Was erlaubt ist". An: alle Panels.
- **Server-Adresse** als Kopierfeld (`https://<instanz>/mcp`) und "In deinem KI-Programm eintragen": kurzer JSON-Schnipsel als Codeblock mit "Beispiel kopieren".
- **Hochladen durch den Agenten** (Hilfetext): kleine Dateien bis 5 MB direkt, große über eine einmalige, kurz gültige Upload-Adresse; gleiche Formatprüfung und Verarbeitung wie bei deinen Uploads; Limit (Beispiel 20 Uploads pro Tag und Schlüssel); Speicherplatz wird geteilt, bei knappem Platz werden Uploads abgelehnt.
- **Zugangsschlüssel:** Liste mit Name, Berechtigung (Pill), erstellt, zuletzt benutzt, Läuft ab, Status (Aktiv, Abgelaufen, Widerrufen) und Aktion "Widerrufen" (Icon, Bestätigungsdialog); unter 1024 Kartenliste mit "endet auf xxxx". Leerzustand "Noch kein Schlüssel". Abgelaufen: Hinweis. Rate-Limit: Warnhinweis oben ("höchstens 60 Anfragen pro Minute").
- **Neuer Schlüssel** (Sheet bzw. Dialog): Name, Berechtigung in drei Stufen als Auswahlkarten: Nur lesen | Lesen und Entwürfe anlegen (Empfohlen, Standard) | Lesen, Schreiben und Veröffentlichen (bei Auswahl roter Warnhinweis, Standard aus), Ablauf 30, 90, 365 Tage oder nie, Passwort zur Bestätigung (Re-Auth, mit Augen-Symbol). "Schlüssel erstellen" ist bis Name und Passwort vorliegen gesperrt. Danach **einmalige Anzeige**: Warnhinweis, Schlüssel (schreibgeschützt), "Schlüssel kopieren", "Fertig, ich habe ihn gesichert"; später nur noch die letzten 4 Zeichen. Der Schlüssel steht nach dem Schließen nicht mehr im DOM (geprüft).
- **Was erlaubt ist** (nur Anzeige): Lesen (Beiträge, Tweets, Sammlungen, Statistik, Profil); Entwürfe anlegen (Bild, Reel, Video, Podcast-Folge, Tweet als Entwurf hochladen, immer privat und "von KI erstellt", eigene Entwürfe ändern und verwerfen); Ändern und Veröffentlichen (nur Stufe 3: Tweets veröffentlichen, ändern, löschen; Titel, Beschreibung, Tags, Sichtbarkeit; Sammlungen; Beitrag in den Papierkorb oder löschen mit ausdrücklicher Bestätigung). **Nicht möglich:** Passwort, Passkeys und Sitzungen; Export, Import, Sicherungen und Sicherungs-Ziel; Einstellungen mit Sicherheitswirkung; Konto löschen.
- **Aktivitätsprotokoll:** letzte 20 Aktionen mit Zeit, Schlüsselname, Werkzeug (technischer Name), Details (bei Uploads Typ und Größe, bei Ablehnung Grund wie "zu groß für direkten Upload" oder "Tageslimit erreicht") und Ergebnis (ok, abgelehnt). Keine Inhalte, keine personenbezogenen Daten.
- **KI-Entwürfe in der Verwaltung:** Alles, was ein Agent anlegt, ist immer Entwurf (Sichtbarkeit privat, Kennzeichnung "Von KI erstellt"); veröffentlichen kann nur die Inhaberin (oder ein Schlüssel der Stufe 3). In der Beitragsliste gibt es den Filter "Entwurf von KI (n)" (auch per `?ai=1`), die Pill "Entwurf von KI" mit Roboter-Symbol (Liste, Kartenliste, Beitrag bearbeiten, Tweets-Liste), ein kleines Roboter-Abzeichen auf der Vorschau und vier feste Icon-Aktionen: Prüfen, Bearbeiten, Veröffentlichen (Bestätigung), Verwerfen (Gefahr, Bestätigung). Sammelaktionen "Alle veröffentlichen" und "Alle verwerfen" erscheinen bei aktivem Filter. Beitrag bearbeiten zeigt einen Hinweis mit Schlüsselname, "Verwerfen" und "Veröffentlichen". Das Dashboard hat oben die Karte "N Entwürfe warten auf dich" mit Button "Entwürfe prüfen".
- **Umsetzungshinweise:** MCP-Endpunkt `/mcp` (Streamable HTTP) hinter Hauptschalter und Token-Prüfung; Datenmodell für Schlüssel (Name, Stufe, Hash des Schlüssels, letzte 4 Zeichen, erstellt, zuletzt benutzt, Ablauf, widerrufen) und Aktivitätsprotokoll (Zeit, Schlüssel, Werkzeug, Typ, Größe, Ergebnis, Grund; keine Inhalte); Re-Auth beim Erstellen; Rate-Limit je Schlüssel; Beiträge erhalten `createdBy` (`owner` oder `ai:<Schlüssel>`) und `draft`; Agenten-Uploads nutzen dieselbe Validierung und Pipeline wie manuelle Uploads, kleine Dateien bis 5 MB direkt, große über einmalige, zeitlich begrenzte Upload-Adressen, Tageslimit und Speicherplatzprüfung; Werkzeuge strikt per Allowlist, Sicherheits- und Backup-Funktionen sind nie erreichbar; Stufe 3 ist nur über den Erstell-Dialog wählbar.
- **Messung:** Chromium 390 / 820 / 1280, Hell und Dunkel: keine Konsolenfehler, keine Überläufe; alle Zustände (aus, leer, Liste, Rate-Limit, widerrufen, Erstellen, einmalige Anzeige) und der Widerrufsdialog geprüft; drei Stufen mit Standard "Entwürfe anlegen" und Warnung bei Stufe 3; KI-Liste, Filter, Veröffentlichen-Dialog, Dashboard-Karte und Bearbeiten-Hinweis geprüft. Die Werkzeugnamen im Protokoll sind absichtlich technische Schlüssel, keine Übersetzungstexte.

### 0.8 Offene Punkte Runde 2

- Esc im Vollbild und echtes Fullscreen auf iOS Safari (dort nur für Video-Element, nicht für die Bühne): nicht geprüft; Fallback `webkitEnterFullscreen` am Video einplanen.
- Embed-URL (`/embed/<id>`) und Ausspielung für Passwort-Beiträge sind Produktseite (m2), hier nur Gestaltung.
- Profil-Links und Bio kommen aus den Instanz-Einstellungen (neue Felder "Links", höchstens 2): Datenmodell offen.
- Karten-Reihen: 4 Einträge je Kategorie (Annahme); Alternative 3.

## 1. Änderungsprotokoll gegenüber m4

Veraltete Passagen sind ersetzt, nicht ergänzt. Spalte "m4" nennt den Ort, der ersetzt wird.

| # | Wunsch | Neu in M5 | Ersetzt in m4 |
|---|---|---|---|
| 1 | Rundungen | Medien 0 px; Buttons, Eingaben, Pills, Segmente, Tags 2 px; Boxen (Karten, Panels, Menüs, Sheets, Dialoge, Tooltips) 4 px. Keine Pillen, keine runden Rail-Buttons, keine runden Pfeile, keine runden Avatare (Abschnitt 4) | 3.6 Radien, 3.1 `--radius-*`, 5.2 Rail und Pfeile, 5.1 Chips, 4 Tab-Anzeiger |
| 2 | Verwaltung auffindbar, Dashboard | Konto oben rechts auf allen Seiten, "Verwaltung" in der Navigation und im Konto-Menü, neue Verwaltungs-Informationsarchitektur mit 8 Zielen, neues Dashboard (Abschnitte 6 und 7) | 5.6 Verwaltung, 6.13 AdminBar |
| 3 | Hell/Dunkel und DE/EN kompakt | Segment `DE \| EN` und Segment mit Sonne, Mond, Bildschirm (nur Symbole, Tooltip, `aria-label`) in Kopfzeile (ab 1200), Konto-Menü und "Mehr" | 5.5 Darstellung als Wortblock, 14.3 Sprachumschalter in der Fußzeile |
| 4 | Suche | Lupe im Feld, Enter sendet, kein "Suchen"-Button; Feld in der Kopfzeile (ab 768), Overlay mobil (Abschnitt 8) | 5.5 Mehr-Seite mit Suchblock und Button |
| 5 | Sammlungen sichtbar | Sammlungen als Karten mit Vorschau, Titel, Kurzbeschreibung und Pfeil (Start, Aside, Mehr, Liste, Verwaltung) (Abschnitt 9) | 5.1 und 5.5 Textlinks |
| 6 | Keine Textlinks im Backend | Alle Listen- und Tabellenaktionen sind Symbol-Knöpfe mit Tooltip und `aria-label`; Text-Links nur mit Symbol (Pfeil, Außen-Link) und Akzentfarbe, nie unterstrichen (Abschnitt 6.5) | 5.6 und m1 bis m3 Textlinks "Bearbeiten, Ansehen, Löschen" |
| 7 | Raster | 4/8-Raster, eine Inhaltsspalte `--col` 640, feste Zonen, Positionsregeln P1 bis P12 (Abschnitt 3) | 3.6 Abstände (lose), 5.2 Karten ohne gemeinsame Achse |
| 8 | Gleiche Breite von Text, Bild, Video | Text, Bild 4:3, Video 16:9, Podcast, Tweet und Aktionszeile haben dieselbe Spaltenbreite (640); Reel-Bühne sitzt in derselben Spalte (3.3) | 5.2 Bild-Karte (Text 16 px eingerückt), Reel-Rail außerhalb der Karte |
| 9 | Immer Hell/Dunkel nach Einstellung | Seite, Kopfzeile, Navigation, Feed-Hintergrund und Karten folgen dem Theme. Nur das Medium selbst (Bühne, Player-Leiste, Verläufe, Dauer-Pille) bleibt dunkel | 3.3 "Feed ist immer dunkel", `--media-surface`, Tab-Leiste `--media-bg` |
| 10 | Mockups aller Ansichten | 47 Ansichten, jede mobil, Tablet (Start, Feed, Verwaltung), Desktop, Hell und Dunkel | Prototyp m4 |

Weitere Folgen: Tab-Leiste und Navigation sind immer Theme-Fläche (`--bg`, Linie `--border`). Die Rail im Reel (vertikal, rechts) entfällt; Pause, Ton und Tempo sitzen in der Player-Leiste im Medium, Info und Teilen in der Aktionszeile. Tweets ohne Avatar-Spalte (Zeilenkopf mit 24-px-Quadrat). Filter-Chips sind jetzt ein verbundenes Segment (Abschnitt 6.3). Die Mehr-Seite verliert den Suchblock.

## 2. Token-Änderungen (`m5-tokens.css`)

Palette, Skins (`standard`, `warm`, `kontrast`) und Kontrastnachweis sind unverändert aus m4. `tokens-contrast.test.ts` läuft grün gegen die neue Datei (183 von 183 Tests, geprüft mit einer Kopie von Test und Datei im Temp-Ordner, `apps/` wurde nicht angefasst).

| Token | m4 | M5 | Grund |
|---|---|---|---|
| `--radius-sm` | 10 px | 2 px | Elemente |
| `--radius-md` | 14 px | 4 px | Boxen |
| `--radius-lg`, `--radius-xl`, `--radius-full` | 20, 28, 999 px | je 4 px, als veraltet markiert (Übergang, damit nichts 999 px behält) | keine Pillen mehr; Programmierer löscht sie nach der Umstellung |
| `--radius-media` | neu | 0 | Medien |
| `--col` | `--feed-col` 30 rem (nur Feed) | 40 rem (640 px), für alles Öffentliche | Inhaltsspalte |
| `--admin-max` | neu | 65 rem (1040 px) | Verwaltung |
| `--rail-w` | 4.5 rem (72) | 5 rem (80) | "Tweets" passt einzeilig |
| `--aside-w` | 17 rem | 17.5 rem (280) | 4er-Raster |
| `--aside-reserve` | neu | 0, ab 1200 = `--aside-w` | Kopfzeile und Spalte fluchten |
| `--topbar-h`, `--filterbar-h` | neu | 56 mobil / 64 ab 768; 48 | Kopfzeile |
| `--grid-gap` | neu | 16, ab 768 24 | 12-Spalten-Raster der Verwaltung |
| `--gutter` | 16 / 32 / 48 | 16 / 24 / 32 | passt in 4/8-Raster, mehr Inhalt |
| `--mosaic-gap` | 2 / 6 px | 4 / 8 px | 4er-Raster |
| `--space-8`, `--space-9` | 72, 112 | 64, 96 | 8er-Raster |
| `--accent-soft` | neu | `#dfecee` / `#12292c` (Warm `#f6e6de` / `#33211a`, Kontrast `#e3eff1` / `#0c2c30`) | aktive Navigation, ausgewählte Karten, Hover auf Karten |
| `--hover`, `--pressed` | neu | Text-Tint 6 % / 10 % (dunkel 8 % / 14 %) | Hover- und Druckzustand |
| `--z-topbar`, `--z-menu` | neu | 20, 30 | Kopfzeile unter Menü |
| `--text-title`, `--text-stat` | neu | 24 px, 28 px | Verwaltungstitel, Kennzahl |
| `--media-surface`, `--media-scrim-top` nutzende Karten | `--media-surface` | entfällt (Karten sind `--surface`) | Wunsch 9 |
| `--font-serif`, `--measure`, `--tap`-Werte | | `--font-serif` entfernt; Rest gleich | |

Kontrast der neuen Paare (WCAG, gerechnet nach der Formel aus m4 3.2): `--accent` auf `--accent-soft` 6,0 (Standard hell) / 7,1 (dunkel), Warm 5,2 / 7,4, Kontrast 7,8 / 9,7; `--text` auf `--accent-soft` 14,5 / 12,9; `--text-muted` auf `--accent-soft` 7,0 / 6,1; `--text-muted` auf `--surface` 8,3 / 6,9; `--on-accent` auf `--accent` 7,1 / 8,5. Der aktive Segment-Zustand (`--bg` auf `--text`) hat 16,2. Alle über 4,5.

## 3. Raster und Positionsregeln

### 3.1 Raster

- Basis 4 px. Alle Abstände sind `--space-1` bis `--space-9` (4, 8, 12, 16, 24, 32, 48, 64, 96). Keine Magic Numbers im Markup.
- Breakpoints: 768 (Icon-Leiste 80, Kopfzeile 64, Gutter 24), 1024 (Textleiste 232, Gutter 32, Konto-Name sichtbar, Verwaltung zeigt Tabellen), 1200 (rechte Spalte 280, Sprache und Theme in der Kopfzeile). Verwaltung nutzt die Textleiste schon ab 768.
- Shell als CSS-Grid mit benannten Bereichen: `nav`, `top`, `main`, `aside`. Navigation steht in allen Breiten zuerst im DOM.
- Öffentliche Inhaltsspalte: `width: min(100%, 640 + 2 x Gutter)`, mittig im Bereich `main`. Inhaltsbreite mobil 358 (bei 390), Tablet und Desktop 640.
- Verwaltung: Inhalt linksbündig, höchstens 1040, 12 Spalten, Fuge 16 / 24. Kacheln `s3` (4 je Zeile ab 1024, 2 je Zeile darunter), Panels `s4` bis `s8` (ab 1024 nebeneinander, darunter gestapelt).

| Schirm | Navigation | Inhalt | Rechts |
|---|---|---|---|
| 390 | Tab-Leiste unten 56 + Safe-Area, 4 Plätze (Verwaltung 5) | 358 breit | keine |
| 820 | Icon-Leiste 80 (Verwaltung: Textleiste 232) | Spalte 640 mittig, Text bei x 130 | keine |
| 1280 | Textleiste 232 | Spalte 640 mittig in 768, Text bei x 296 | 280 (Über, Sammlungen, Tags) |

### 3.2 Positionsregeln (verbindlich, gemessen, siehe 12)

- **P1 Textkante.** Jeder Text beginnt auf der linken Spaltenkante x0: Seitentitel, Zeilenkopf, Titel, Beschreibung, Tweet, Datum, Folgen. Gemessen: ein einziger Wert je Breite (16 / 130 / 296 px). Einzige Ausnahme P6.
- **P2 Gleiche Breite.** Medium, Text, Zeilenkopf und Aktionszeile eines Beitrags sind gleich breit (Spaltenbreite). Bild 4:3 (640 x 480), Video 16:9 (640 x 360), Reel-Bühne 640 breit, Podcast-Player 640. Auch mobil sitzt das Bild 16 px eingerückt wie der Text (358 x 358 x 3/4), nur die Reel-Bühne läuft mobil randlos (P5).
- **P3 Aktionszeile.** Jeder Beitrag endet mit einer Zeile von 48 px Höhe direkt unter Text und Tags (4 px Abstand). Links das Datum (`--text-xs`, gedämpft), rechtsbündig die Aktionen in fester Reihenfolge: Bearbeiten (nur Inhaberin, Stift), Info (Symbol `info-circle`, nicht bei Tweets), Teilen (`share-3`). Teilen steht immer ganz rechts, Knöpfe 44 x 44 mit 4 px Abstand, die Knopfbox ragt 8 px über die Spaltenkante, damit das Symbol optisch auf der Kante steht. Gemessen: rechte Kante des Teilen-Knopfs je Breite ein einziger Wert (382 / 778 / 944), vertikaler Versatz in der Zeile immer 2 px, egal wie lang der Text ist.
- **P4 Player-Leiste gehört ins Medium.** Pause/Abspielen, Ton und Tempo (Text "1×", Ring bei Wert ungleich 1) liegen in der Leiste am unteren Rand der Medienfläche (Video, Reel); Abspielleiste 3 px unten, 16 px Greifzone. Die Aktionszeile enthält nie Player-Steuerung. Podcast: vollständiger Player unter dem Text (Zeit, Leiste, Stopp, 15 zurück, Start, 30 vor, Tempo).
- **P5 Reel.** Ab 768 steht das Reel in der Spalte: Medium-Fläche 640 breit, Höhe `clamp(360, 100dvh - 64 - 48 - 200, 720)`, darin das Video 9:16 mittig (Letterbox in `--media-bg`, nie beschnitten), darunter Titel, Tags und Aktionszeile auf der Spaltenachse. Unter 768 ist das Reel eine Vollbild-Folie (Fläche randlos, `contain`); Titel (2 Zeilen), Beschreibung (2 Zeilen) und Tags stehen weiß auf dem Verlauf an der Textkante x0; die unterste Zeile teilt sich Player-Leiste (links) und Aktionen (rechts), Teilen bleibt ganz rechts auf derselben Achse wie bei allen Beiträgen.
- **P6 Medienobjekt-Zeile.** Zeilen mit führender Vorschau (Podcast-Karte 96, Folge 56, Suchtreffer 64, Sammlungskarte 48, Verwaltungsliste 48) haben ein quadratisches Medium links, der Text beginnt 12 oder 16 px rechts davon. Das gilt je Listentyp einheitlich und ist die einzige Abweichung von P1. Beschreibung, Player und Aktionszeile der Podcast-Karte stehen wieder auf x0.
- **P7 Titelzeile.** Öffentliche Seiten: `h1` auf x0. Verwaltung: Titelzeile 48 px mit Titel links (Symbol plus 24 px fett, bei Unterseiten Zurück-Pfeil) und Aktionen rechtsbündig (secondary vor primary, ein Primärknopf je Ansicht), optional eine gedämpfte Zeile darunter; danach 24 px Abstand zum Raster.
- **P8 Konto oben rechts.** Der Konto-Knopf ist auf jeder Seite das letzte Element der Kopfzeile, rechtsbündig (Gutter). Ausnahme Anmeldung: dort Sprache und Theme.
- **P9 Suche links.** Das Suchfeld in der Kopfzeile beginnt exakt auf der Spaltenkante x0 (Formel: `padding-left: max(Gutter, (100% - Aside - 640) / 2)`), damit Suche und Seitentitel fluchten.
- **P10 Navigation.** Alle drei Formen (Tab-Leiste, Icon-Leiste, Textleiste) haben dieselben Einträge in derselben Reihenfolge, Symbol 24 px, aktiver Eintrag = Fettdruck plus `--accent-soft` plus 3-px-Balken (nicht nur Farbe). Verwaltungs-Eintrag steht abgesetzt unter einer Linie (nur Besitzerin, ab 1024; sonst Konto-Menü und "Mehr").
- **P11 Listenaktionen.** Aktionen einer Tabellen- oder Listenzeile stehen in vier festen Plätzen rechtsbündig: Bearbeiten, Ansehen, Link kopieren (bei Fehler: Erneut versuchen), Löschen (Gefahrfarbe, zuletzt). Nicht verfügbare Aktionen bleiben als deaktivierter Knopf stehen; die Plätze springen nie.
- **P12 Menüs gleichartig.** Konto-Menü, "+"-Sheet, Mehr-Listen und Navigation nutzen dieselbe Zeile: 44 px hoch (Sheet 64), Symbol 24 links, Text, optional Pfeil rechts, 12 px Innenabstand, Gefahr nur beim Abmelden und getrennt durch eine Linie.

### 3.3 Vertikaler Rhythmus eines Beitrags (alles Vielfache von 4)

24 oben, Medium, 12, Titel (19 px, 600), 4, Beschreibung, Tags-Zeile (44), Aktionszeile (48, 4 Abstand), 8 unten, 1-px-Trenner von x0 bis x0+640. Mosaik, Listen und Panels: 16 oder 24 zwischen Gruppen, 4 oder 8 innerhalb.

## 4. Radius-Regeln

Eine Regel, geprüft per `getComputedStyle` (Abschnitt 12).

| Klasse | Radius | Beispiele |
|---|---|---|
| Medien | 0 | Bilder, Videos, Reel- und Video-Bühne, Cover, Avatare und Initialen-Quadrate, Vorschauen und Vorschaubilder, Mosaik-Kacheln inklusive Tweet-Kachel, Dauer-Pille ausgenommen (Label, 2 px) |
| Elemente | 2 | Buttons, Icon-Buttons, Eingaben, Selects, Segmente (Container; innere Knöpfe 0, werden vom Container beschnitten), Pills, Tags, Tabs (obere Ecken), Menüzeilen, Kopfzeilen-Konto, "+"-Knopf der Tab-Leiste, Meter, Skalenfüllungen |
| Boxen | 4 | Karten (Sammlung, Kennzahl, Schnellaktion, Navigationskarte), Panels, Einstellungsboxen, Hinweise, Dropzone, Menü (Popover), Sheet (oben), Dialog, Tooltip, Toast, Anmeldebox, Auswahlkarte (Sichtbarkeit, Farbwelt) |
| Nie | | `50%`, `999px`, Kreise, runde Schalter. Schalter (Switch) sind 2-px-Rechtecke mit eckigem Griff; Radiogruppen sind Segmente oder Auswahlkarten, keine Kreise |

Ersatz: runde Rail-Buttons werden Icon-Buttons (2 px), runde Pfeile (Feed) werden Quadrate mit Rand (2 px), Pillen-Filter werden ein verbundenes Segment, Pillen-Navigation wird Rechteck-Eintrag mit Balken, "+" ist ein 2-px-Quadrat (Tab-Leiste) bzw. Button (Textleiste).

## 5. Informationsarchitektur der Verwaltung

Drei Gruppen, acht Ziele, ein Seitenaufbau. Der Sprung in die Verwaltung ist von überall in einem Klick erreichbar: Konto-Menü oben rechts, Navigationseintrag "Verwaltung" (ab 1024), "Mehr" (mobil), Kachel in "Mehr".

| Gruppe | Ziel | Route | Symbol | Inhalt | Primäraktion |
|---|---|---|---|---|---|
| (oben) | Übersicht | `/admin` | `layout-dashboard` | Dashboard (Abschnitt 7) | keine (Ansehen) |
| Inhalt | Beiträge | `/admin/media` | `stack-2` | Medienliste, Filter Typ, Status, Suche; Unterseiten Hochladen, Bearbeiten | Neu erstellen |
| Inhalt | Tweets | `/admin/notes` | `message-circle` | Editor plus Liste | Veröffentlichen |
| Inhalt | Sammlungen | `/admin/collections` | `folders` | Karten, Reihenfolge und Sichtbarkeit | Neue Sammlung |
| Veröffentlichen | Teilen und Feeds | `/admin/share` | `rss` | Feed-Adressen, Einbetten, Show-Angaben (Podcast) | Speichern |
| Veröffentlichen | Statistik | `/admin/stats` | `chart-bar` | Aufrufe, Wiedergaben, Top-Beiträge, anonym | Zeitraum wählen |
| System | Daten | `/admin/data` | `database` | Export, Import, Sicherungen | Export starten |
| System | Einstellungen | `/admin/settings` | `settings` | Reiter Instanz (Name, Sprache, Tweets, Autoplay, Zählung), Darstellung (Farbwelt, Hell/Dunkel), Sicherheit und Konto (Passkeys, Passwort, Wiederherstellungscodes) | Speichern |

- **Desktop und Tablet (ab 768):** Textleiste 232 mit dem Button "Neu erstellen" ganz oben (Serial Position, Fitts), Gruppenüberschriften (`--text-xs`, gedämpft), Einträge 44 px. Kopfzeile: Kontext "Verwaltung" links, Konto rechts (ab 1200 mit Sprache und Theme).
- **Mobil:** untere Leiste mit 5 Plätzen: Übersicht, Beiträge, "+" (Mitte, 48 px, Akzent), Tweets, Mehr. "Mehr" (`/admin/more`) listet Sammlungen, Teilen und Feeds, Statistik, Daten, Einstellungen als Navigationskarten, darunter Sprache und Theme, "Zur Seite" und (abgesetzt, Gefahr) Abmelden. Aktiv ist "Mehr" auch auf diesen Unterseiten.
- **Einheitlicher Seitenaufbau:** Titelzeile (P7), dann Raster. Reihenfolge im DOM und beim Tabben: Titelzeile, Werkzeugleiste (Segment, Filter, Suche), Inhalt. Unterseiten (Hochladen, Bearbeiten) zeigen links vom Titel einen Zurück-Pfeil (Icon-Button) und den Namen des Beitrags als gedämpfte Zeile.
- **Gefährliche Aktionen** (Löschen, Abmelden) sind räumlich getrennt: eigenes Panel mit Rand in Gefahrfarbe (Bearbeiten), letzter Platz der Zeile (Listen), abgesetzt nach einer Linie (Menü). Jede Löschung fragt per Dialog nach (Abbrechen links, Gefahr-Button rechts).
- **Konto-Menü, Einstellungen:** Einstellungen sind nur noch ein Ziel (Reiter statt vieler Seiten); `/admin/account` und die Instanz-Einstellungen aus M3 werden dort Reiter.

## 6. Komponentenkatalog

Alle Texte als `copy`-Schlüssel. Alle Zustände: default, hover (nur `(hover: hover) and (pointer: fine)`), focus-visible (3 px `--focus-ring`, 2 px Abstand; auf Medienfläche zusätzlich 2 px dunkler Spalt), active (`scale(0.97)`, 100 ms), disabled (Deckkraft 0,38, nativ `disabled`), loading (`aria-busy`, Deckkraft 0,75, Beschriftung wechselt), empty, error. Keine Animation auf Tastaturaktionen. Nur `transform` und `opacity`, nie `transition: all`.

### 6.1 Button (`.btn`)
44 px hoch (`--tap`), Innenabstand 0 / 16, Symbol 24 links vom Text (8 px), Schrift 15 px, 600, `white-space: nowrap`, Radius 2. Vier Stufen, überall gleich: **primary** (Akzent, `--on-accent`; höchstens einer je Ansicht), **secondary** (`--surface`, 1 px `--border-strong`), **ghost** (Akzenttext, ohne Rand, nur für Zusatzaktionen mit Symbol), **danger** (Rand und Text `--danger`). Breite: Inhalt; in Formularen und Anmeldung `btn-block`. Kontrast: `--on-accent` auf `--accent` 7,1 / 8,5. Zustände wie oben; loading ersetzt die Beschriftung (z. B. `login.submitting`).

### 6.2 Icon-Button (`.iconbtn`)
44 x 44, Symbol 24, Radius 2, transparent; Varianten `accent` (gefüllt, z. B. Folge abspielen) und `danger`. Jeder Icon-Button hat `aria-label` und `data-tip` (gleicher Text). Tooltip: ein gemeinsames Element, `role="tooltip"`, `--text` auf `--bg`, 4 px Radius; erscheint bei Maus nach 350 ms (zweiter innerhalb 600 ms sofort, ohne Animation), bei Tastaturfokus sofort, nie auf Touch; Escape schließt; erreicht die Kante, klemmt er und weicht nach oben aus. Aktiv-Zustand (`aria-pressed`, `aria-expanded`) = `--accent-soft` und Akzentfarbe.

### 6.3 Segment (`.seg`)
Ein Muster für Filter, Sprache, Hell/Dunkel, Sichtbarkeit, Zeitraum: verbundene Knöpfe, 1 px `--border-strong` als Schatten (kein Layout), Container-Radius 2, Segment 44 hoch, mindestens 44 breit, 1 px Trenner. Aktiv: `--text` Hintergrund, `--bg` Text, 600 (kein Farb-Signal allein, `aria-pressed`). **Filter-Variante:** Symbol 24; nur das aktive Segment zeigt das Wort (Touch kennt keinen Hover), die übrigen Tooltip und `aria-label`; scrollt horizontal ohne Balken, wenn Wort oder Zoom mehr brauchen. **Sprache:** `DE`, `EN` als Text, `aria-label` "Deutsch" / "English". **Hell/Dunkel:** `sun`, `moon`, `device-desktop` mit Tooltip "Hell", "Dunkel", "System". Tab: je Segment ein Tab-Stopp, Leertaste und Enter schalten, kein Pfeil-Roving.

### 6.4 Pill (`.pill`)
24 px hoch, Radius 2, 13 px / 500, Symbol 16 plus Text (Farbe trägt nie allein): neutral (Sichtbarkeit "Nur mit Link", "Privat"), `ok` ("Öffentlich", "Läuft"), `warn` ("Wird verarbeitet"), `bad` ("Fehlgeschlagen"), `acc`. Tags in Eingaben (Tag-Pill) haben 32 px mit Entfernen-Symbol und 44-px-Trefferfläche.

### 6.5 Links
Nie unterstrichen. Erkennbar durch Akzentfarbe und Symbol: Rück-Pfeil (`arrow-left`), Vorwärts-Pfeil (`arrow-narrow-right`), Außen-Link (`external-link`). Hashtags (`#meer`) Akzentfarbe, 44 px Trefferfläche, 8 px Innenabstand, Hover `--hover`. In Verwaltung gibt es keine Textlinks in Zeilen: Bearbeiten, Ansehen, Link kopieren, Löschen sind Icon-Buttons (P11). Fokus: Ring.

### 6.6 Suchfeld
Siehe Abschnitt 8.

### 6.7 Account-Menü
Siehe Abschnitt 10.

### 6.8 Karten
- **Sammlungskarte (`.cc`)**: 48 hoch, Vorschau 48 x 48 (0 Radius), Titel (600, eine Zeile mit Ellipse, in der Aside zweizeilig), Kurzbeschreibung (13 px, gedämpft, Ellipse), Chevron rechts; Rand 1 px `--border`, Radius 4; Hover und Fokus `--accent-soft` mit Akzentrand. Aside: gestapelt; Start: waagerechte Reihe (mobil scrollbar, ab 768 drei Spalten); Mehr: Raster.
- **Sammlungs-Großkarte (`.ccbig`)**: 2 x 2 Vorschau-Raster (0 Radius), Titel mit Symbol, Beschreibung.
- **Kennzahl (`.stat`)**: Titel plus Symbol, Wert 28 px / 700 tabellarisch, Hinweis 13 px; Fehlerkachel Rand `--danger`. Als Link, wenn sie zu einer Liste führt.
- **Schnellaktion (`.qa`)**: 48-Quadrat mit Symbol auf `--accent-soft`, Titel, Hilfetext (nur ab 768).
- **Navigationskarte (`.navcard`)**: 48 hoch, Symbol Akzent, Text, Chevron.
- **Panel (`.panel`)**: `--surface`, 1 px `--border`, Radius 4, 16 Innenabstand, Kopf 44 hoch mit Titel (19 px, 600) und Aktion rechts.

### 6.9 Tabellen und Listen
Tabelle (ab 1024): Kopfzeile 48, Zeilen mit 8 / 12 Innenabstand (Vorschau 48), 1 px Trenner, Hover `--hover`, Spalten Vorschau, Titel (mit Typ-Symbol), Status (Pill), Datum (tabellarisch), Aktionen (rechtsbündig, vier feste Plätze). `<caption>` für Screenreader, `scope="col"`. Liste (unter 1024): Vorschau 48, Titel, Meta (Typ-Symbol, Typ, Datum, Dauer), Pill, darunter die Aktionszeile rechtsbündig. Leer: Symbol, Titel, Hinweis, Reset-Button. Ende: `list.count` ("17 von 17 Beiträgen"). Bulk-Auswahl ist nicht Teil von M5.

### 6.10 Formular
Beschriftung über dem Feld (15 px, 600), Eingabe 44 hoch, 16 px Schrift, 1 px `--border-strong`, Radius 2; Hilfetext darunter (13 px), Fehler darunter mit Symbol und `--danger`, `aria-invalid`, `aria-describedby`. Zeichenzähler rechts unter dem Feld (`--warning` ab 180, `--danger` über 200). Schalter (Switch) 48 x 24, `role="switch"`, 44-px-Trefferfläche, Zustand per Position und Farbe. Auswahlkarten (`.choice`) statt Radio-Kreise: Symbol, Titel, Kurzhilfe, aktiv `--accent-soft` plus Akzentrand. Passwort mit Anzeigen-Knopf (`eye` / `eye-off`).

### 6.11 Sheets, Dialoge, Toast
Mobil Boden-Sheet (oben 4 px, Griff 48 x 4 mit 2 px), ab 768 zentrierter Dialog 28 rem (breit 36 rem), sonst Regeln aus m4 6.14. Toast 4 px, `--text` auf `--bg`, 3,2 s, `role="status"`, steht über der Tab-Leiste. Bestätigungsdialog (Löschen): Titel, Text, rechtsbündig Abbrechen (secondary) und Gefahr-Button.

### 6.12 Weitere
Tabs (Einstellungen): 44 hoch, aktiv Akzent, 600, 3-px-Balken unten (kein Textunterstrich). Meter: 8 px hoch, 2 px Radius, Füllung per `scaleX`, `role="progressbar"` mit Werten. Hinweis (`.notice`): Symbol plus Text, Varianten `warn`, `bad`, `ok`. Dropzone: gestrichelter Rand 2 px, 4 px Radius, Symbol, Text, Button.

## 7. Dashboard (Übersicht)

Ziel: in 5 Sekunden sehen, ob etwas zu tun ist (Fehler, Verarbeitung, Speicher, Sicherung), und die drei häufigsten Aktionen ohne Menü erreichen. Keine Eitelkeitsmetriken: keine Aufrufe, keine Wiedergaben, keine Zeitreihen (die stehen auf "Statistik").

Aufbau von oben (12-Spalten-Raster):
1. Titelzeile: "Übersicht" und gedämpfte Zeile; Aktion "Zur Seite" (secondary, ab 768 mit Text, mobil Icon-Button).
2. **Schnellaktionen** (4 x `s3`): Foto oder Video hochladen, Kurzbeitrag schreiben, Podcast-Folge hinzufügen, Sammlung anlegen. Mobil 2 x 2 mit Symbol über dem Titel.
3. **Kennzahlen** (4 x `s3`): "Veröffentlicht" (Anzahl, Hinweis "n davon diese Woche"), "In Verarbeitung" (Anzahl, Hinweis "Dauert meist wenige Minuten"), "Fehlgeschlagen" (Anzahl, Rand in `--danger` nur wenn größer 0, sonst neutral "Alles in Ordnung"), "Speicher" (2,4 von 20 GB mit Meter). Die ersten drei verlinken auf Beiträge.
4. **Zuletzt veröffentlicht** (`s7`): fünf Zeilen (Vorschau, Titel, Typ-Symbol, Datum, Dauer, Aktionen Bearbeiten und Ansehen), Link "Alle Beiträge" mit Pfeil.
5. **Verarbeitung und Fehler** (`s5`): laufende Verarbeitungen mit Fortschritt und Prozent; fehlgeschlagene mit Fehlertext (`media.errorUnsupported` usw.) und Icon-Buttons Erneut versuchen und Löschen.
6. **Zustand der Instanz** (`s5`): Hintergrunddienst (Pill), Datenbank (Pill), Speicher gestapelt nach Typ (Videos, Bilder, Audio) mit Legende.
7. **Sicherungen** (`s7`): die letzten drei mit Zeitpunkt und Größe, "Aktuell"-Pill, Button "Jetzt sichern", Warnhinweis (`backup.sameDiskNote`, wenn Sicherung auf demselben Datenträger).

Zustände: neue Instanz (keine Beiträge: Kennzahlen 0, "Zuletzt veröffentlicht" zeigt `media.emptyTitle` mit Button Hochladen), keine Sicherung (`backup.emptyBody`), Dienst gestört (Pill `bad`, Hinweis), Ladefehler (`admin.loadError` mit Erneut versuchen), Speicher über 90 % (Meter in `--warning`, Hinweis). Daten kommen aus den vorhandenen M1 bis M3 Endpunkten (Medienliste mit Status, Backup-Stand, Speichernutzung); ob eine gebündelte Übersichtsabfrage nötig ist, entscheidet der Programmierer (offen, Abschnitt 15).

## 8. Suche

- **Desktop und Tablet (ab 768):** Feld in der Kopfzeile, beginnt auf der Spaltenkante (P9), 44 hoch, Lupe (`search`) links im Feld, Platzhalter "Suchen", rechts ein `/`-Hinweis (verschwindet im Fokus), Breite bis 640. Enter sendet, es gibt keinen Button. Taste `/` fokussiert das Feld (nicht in Eingaben und nicht bei geöffnetem Dialog). Escape leert und verlässt (im Prototyp nicht umgesetzt).
- **Mobil:** Lupe als Icon-Button in der Kopfzeile (links vom Konto). Tipp öffnet ein Vollbild-Overlay (`<dialog>`): Feld oben mit Lupe, Schließen (X) rechts, darunter "Zuletzt gesucht" (Chips mit Lupe, 44 hoch) und Tags. Tastatur öffnet sofort (`enterkeyhint="search"`), Enter sendet und schließt.
- **Ergebnisseite** (`/search?q=`): `h1` "Treffer für „wellen“", Filter-Segment, Liste (P6: Vorschau 64, Titel mit Treffer in `<mark>`, Typ-Symbol, Typ, Datum). Leer: "Nichts gefunden" mit Hinweis. Ohne Begriff: "Zuletzt gesucht" und Tags. Fehler und Limit: `search.error`, `search.rateLimited` wie bisher.
- Kein "Suchen"-Button, kein Label über dem Feld (`aria-label` `search.label`), kein Zähler.

## 9. Sammlungen

Auffällig als Karten, nie als Textlinks: Aside (gestapelt), Start (Reihe unter dem Profilkopf), Mehr (Raster), Liste `/collections` (Großkarten mit 2 x 2 Vorschau, 1 bis 3 Spalten), Detail `/c/<id>` (Zurück-Pfeil, Titel, Beschreibung, Button "Als Feed ansehen" mit Wiedergabe-Symbol und Teilen, darunter das Mosaik der Beiträge). Verwaltung: Karten mit 4 Vorschauen, Titel, Anzahl, Sichtbarkeits-Pill und Icon-Buttons (Bearbeiten, Ansehen, Löschen), dazu die gestrichelte Karte "Neue Sammlung". Eigene Titel von 200 Zeichen brechen in Listen und Großkarten um und werden nur in schmalen Karten gekürzt (Ellipse, voller Name im `aria-label`).

## 10. Konto-Menü

- **Auslöser:** oben rechts, 44 hoch. Angemeldet: Quadrat 32 mit Initialen ("ML", Akzent), ab 1024 zusätzlich Name und `chevron-down`; `aria-haspopup`, `aria-expanded`, `aria-controls`, `aria-label` "Konto und Menü". Besucher: Icon-Button `user` mit `aria-label` "Darstellung und Anmeldung".
- **Inhalt angemeldet** (320 breit, 4 px, Schatten `--shadow-2`, Ursprung oben rechts): Kopf (Quadrat 40, Name, "Inhaberin"); Verwaltung (Pfeil), Neu erstellen, Einstellungen (Pfeil); Linie; Zeile "Sprache" mit Segment `DE | EN`; Zeile "Darstellung" mit Segment Sonne, Mond, System; Linie; in der Verwaltung zusätzlich "Zur Seite"; Abmelden (`--danger`, abgesetzt).
- **Besucher:** Sprache, Darstellung, Linie, "Anmelden".
- **Verhalten:** öffnet unter dem Knopf mit `opacity` und `scale(0.97 → 1)` in 180 ms; bleibt beim Wechsel von Sprache oder Theme offen (Prototyp rendert neu, Fokus bleibt); schließt mit Escape (Fokus zurück auf den Auslöser), Klick außerhalb und Routenwechsel. Tab-Reihenfolge von oben nach unten. Abmelden setzt die Ansicht auf Besucher und zeigt `login.loggedOut`.

## 11. Ansichten (Route, Aufbau, Besonderheiten)

Alle in `prototype-m5/index.html` anwählbar. M = 390, T = 820, D = 1280.

| Ansicht | Route | Aufbau |
|---|---|---|
| Start | `/` | Profilkopf (56-Quadrat, Name 24, Zeile, Teilen), Sammlungs-Reihe, Filter-Segment (sticky), Mosaik (Justified, Fuge 4/8, Reel 9:16, Video 16:9, Bild 1:1, Podcast 1:1, Tweet 1:1 oder 2:1, alle 0 Radius), Endnotiz. D: rechte Spalte |
| Feed gemischt, Reels, Videos, Bilder, Podcasts | `/feed`, `/reels` usw. | Filter-Leiste 48 (Spaltenkante), Feed-Container (innerer Scroll, Snap `proximity`, bei Reels `mandatory`), Beiträge nach P1 bis P6, Endzustand mit "Nach oben" und "Zur Startseite"; ab 1024 Pfeile (Quadrate) rechts neben der Spalte |
| Tweets | `/notes` | `h1`, Compose-Zeile (Inhaberin), Liste: Zeilenkopf (Quadrat 24, Name, Pill bei "Nur mit Link"), Text, Aktionszeile (P3) |
| Tweet | `/n/<id>` | Zurück-Pfeil, Text 22 bis 30 px, Aktionszeile |
| Podcast | `/podcast` | Zurück-Pfeil, Cover 224 (M: 100 % bis 224), `h1`, Beschreibung, Sammlung und Teilen, Folgenliste (Cover 56, Titel, Datum, Dauer, Play-Knopf rechts), Player klappt unter der Folge auf |
| Mehr | `/more` | `h1`, Bereiche (Navigationskarten), Sammlungen (Karten), Über, Darstellung (Segmente), Konto (Verwaltung, Einstellungen oder Anmelden), RSS und Quellcode als Symbol-Links |
| Suche | `/search` | Abschnitt 8 |
| Sammlungen, Sammlung | `/collections`, `/c/<id>` | Abschnitt 9 |
| Anmeldung | `/login` | Kopfzeile (Marke, Sprache, Theme), Box 400 mittig (Titel, E-Mail, Passwort mit Anzeigen-Knopf, Anmelden primary, "oder", Passkey secondary, "Passwort vergessen?" mit Schlüssel-Symbol); Fehlerzustand mit Hinweisblock und Feldfehler |
| Verwaltung | `/admin/*` | Abschnitte 5 und 7; Beiträge (Tabelle oder Liste), Hochladen (Dropzone, Warteschlange mit fertig, lädt, verarbeitet, fehlgeschlagen, Tipps), Bearbeiten (Vorschau 4:3 plus Datei links, Angaben, Sichtbarkeit, Sammlungen, Gefahrbereich rechts), Tweets, Sammlungen, Teilen, Statistik (Balken je Tag, Top-Beiträge), Daten, Einstellungen (3 Reiter) |
| Overlays | `?open=menu\|search\|speed\|share\|info\|compose\|new` | Konto-Menü, Such-Overlay, Tempo-Sheet, Teilen-Sheet, Info-Sheet, Tweet schreiben, "+"-Sheet |

## 12. Messprotokoll (Prototyp, Chromium, ein Browser-Fenster, danach geschlossen)

Geprüft: 35 Routen und Overlays, je 390 x 844, 820 x 1100, 1280 x 800, Hell und Dunkel, Deutsch (210 Seitenaufrufe) und Englisch (Wiederholung).

| Prüfung | Ergebnis |
|---|---|
| Konsolenfehler und Seitenfehler | 0 (DE und EN) |
| Horizontales Überlaufen (`scrollWidth > innerWidth`) | 0 (DE und EN, nach Korrekturen an Anmeldung EN und Verwaltung/Teilen 820) |
| Fehlende Symbole (`<use>` ohne `<symbol>`) | 0 |
| Rohe Schlüssel als sichtbarer Text | 0 |
| Radius größer 4 px (alle Elemente aller Seiten) | 0 |
| Medien (`img`, `video`, `.tile`, `.avatar`, `.stage`, `.th`, `.cov`, `.preview`) | immer 0 px |
| Buttons, Icon-Buttons, Eingaben, Pills, Tags, Menüzeilen, Segment-Container | 2 px (`.seg button` und mobile Tab-Leisten-Einträge 0, vom Container beschnitten) |
| Boxen (Karten, Panels, Menü, Toast, Hinweise, Dropzone, Auswahlkarten, Anmeldebox) | 4 px |
| Teilen-Knopf, rechte Kante je Breite (Tweets, Feed gemischt, Bilder, Videos) | M 382, T 778, D 944 (ein Wert, unabhängig von der Textlänge) |
| Vertikaler Versatz des Teilen-Knopfs in der Aktionszeile | immer 2 px |
| Linke Textkante (Titel, Text, Beschreibung, Zeilenkopf, Medium, Aktionszeile, Player) | M 16, T 130, D 296 (ein Wert); nur die Podcast-Karte hat zusätzlich den Text neben dem Cover (P6) bei +112 |
| Breite von Medium, Text, Zeilenkopf, Aktionszeile, Player | M 358, T und D 640 (ein Wert) |
| Kopfzeile, Suchfeld links | auf der Spaltenkante (T 126, D 296) |
| Zielgrößen | alle Knöpfe, Segmente, Karten, Tags 44 hoch und mindestens 44 breit; Ausnahme nur sichtbar kleiner, aber mit 44-px-Trefferfläche über `::before` oder `::after`: Schalter (48 x 24), Tag-Entfernen (24), Checkbox (20, Label 44 hoch) |
| Kontrast | `tokens-contrast.test.ts` gegen `m5-tokens.css`: 183 von 183 grün |
| Fokusring | `outline: 3px solid`, sichtbar auf Hell, Dunkel und auf Medien |

Funktionsproben (alle bestanden, 34 Schritte): Konto-Menü öffnen, Hell/Dunkel und DE/EN darin schalten (Menü bleibt offen), Escape; Start-Filter; Suche per Enter (Desktop und Mobil-Overlay, ohne Suchen-Button); Autoplay-Aktivierung im Feed; Tempo-Sheet öffnen, 1,5× wählen, Sheet schließt; Ton; Tastatur-Sprung im Feed; Teilen-Sheet; Podcast öffnen, Abspielen, 15 zurück, Stopp, Tempo 2×; "+"-Sheet mit drei Zeilen und Weiterleitung; alle acht Verwaltungsziele über die Navigation mit richtigem aktivem Eintrag; Beiträge-Filter (17 auf 3); Lösch-Rückfrage; Abmelden (Konto-Knopf wird zum Besucher-Knopf); Mobil: Verwaltungsleiste mit 5 Plätzen.

## 13. Neue Texte (`copy.de.json`, `copy.en.json`)

Bestehende Schlüssel sind nicht umbenannt. Neu: 77 Schlüssel je Sprache in den bestehenden Gruppen `adminBar` (`toSite`), `search` (`recentTitle`), `login` (`errorWrong`, `errorWrongField`), `collection` (`asFeed`, `itemCount`), `upload` (`drop`, `formats`, `formatsAudio`, `chosen`, `queue`, `tipsTitle`, `tipFormat`, `tipRatio`, `tipLeave`), `stats` (`range`, `rangeDays`, `axisStart`, `axisEnd`, `noteTitle`) und in neuen Gruppen `topbar` (3), `accountMenu` (4), `more` (4), `adminNav` (12), `dash` (23), `list` (2), `edit` (6), `settings` (3). DE und EN sind Schlüssel für Schlüssel synchron (1058 je Datei). Der Prototyp (`copy.js`) ist daraus erzeugt. Wiederverwendet werden u. a. `shell.*`, `mosaic.chip*`, `stream.*`, `player.*`, `podcast.*`, `notes.*`, `composer.*`, `newSheet.*`, `shareSheet.*`, `media.*`, `visibility.*`, `backup.*`, `export.*`, `import.*`, `account.*`, `theme.*`, `prefs.*`.

## 14. Barrierefreiheit (Ergänzung zu m4 Abschnitt 8)

- Kontrast und Ziele siehe Abschnitte 2 und 12. Hell und Dunkel einzeln geprüft (Token-Test), nicht ineinander umgerechnet.
- Landmarken: `header` (Kopfzeile), `nav` mit Namen (Hauptnavigation bzw. Verwaltung), `main`, `aside`. Skip-Link zuerst. `h1` je Ansicht genau eins (im Feed versteckt).
- Konto-Menü, Segmente, Tabs: Rollen und Zustände (`aria-expanded`, `aria-pressed`, `aria-selected`, `role="switch"` mit `aria-checked`). Icon-only immer mit `aria-label`, Tooltip nie alleiniger Name.
- Fokusreihenfolge = optische: Kopfzeile (Suche, Sprache, Theme, Konto), Navigation, Inhalt. Fokus geht nach Menü-Schließen auf den Auslöser, nach Sheet-Schließen ebenfalls.
- Farbe trägt nie allein: aktive Navigation (Balken, Fettdruck), Pills (Symbol), Fehler (Symbol, Text), Segment (Inversion plus `aria-pressed`).
- `prefers-reduced-motion`: alle Animationen 0,01 ms, Sheets erscheinen sofort, Autoplay aus.
- Zeichen und Zoom: Layout bricht bei 200 % nicht (Titel umbrechen, Tabs und Filter scrollen).

## 15. Offene Fragen, Annahmen, nicht Geprüftes

Annahmen (gelten ohne Gegenwort):
1. Spaltenbreite 640 (nicht 560): bei 1280 mit Aside bleibt 64 px Rand je Seite; Videos 16:9 werden 640 x 360 (Lesbarkeit der Beschreibung, 64 Zeichen je Zeile).
2. Reels stehen ab 768 als 9:16-Video in einer 640 breiten Medienfläche (dunkle Seitenbänder, Höhe bis 720), mobil als Vollbild-Folie. Alternative: Reel-Bühne schmaler als die Spalte (mittig, 9:16, ohne Bänder); wirkt leichter, bricht aber P2. Empfehlung: Annahme beibehalten.
3. Dashboard-Kennzahlen: Veröffentlicht, In Verarbeitung, Fehlgeschlagen, Speicher. Alternative "Entwürfe oder Privat" statt "Veröffentlicht diese Woche".
4. Sprache und Theme stehen ab 1200 in der Kopfzeile, darunter nur im Konto-Menü und in "Mehr" (Hick).
5. Verwaltung nutzt schon ab 768 die Textleiste (Rail 80 ist zu schmal für "Einstellungen").
6. Tweet-Kachel im Mosaik ist 0 Radius (Kachel gleich Medium).

Offene Fragen an Samuel:
- Soll das Konto-Menü auch für Besucher einen Anmelden-Eintrag zeigen (Annahme: ja, Symbol `user`)? Alternative: gar kein Symbol für Besucher, Anmeldung nur über "Mehr".
- Statistik: bleibt sie eigener Menüpunkt oder gehört sie als Reiter in "Übersicht"? (Annahme: eigener Punkt.)
- Wird "Verwaltung" für Besucherinnen nie angezeigt (Annahme) oder als Hinweis "Anmelden" in der Navigation?

Für den Programmierer offen:
- Gebündelte Übersichtsabfrage für das Dashboard (Anzahl nach Status, Speicher nach Typ, Dienststatus) oder mehrere bestehende Aufrufe.
- Routen: der Prototyp nutzt Hash-Routen (`#/feed/reel/<id>`); Produktion behält `/feed/<id>`, `/reels`, `/videos`, `/images` aus m4 12.3.
- `--radius-lg`, `--radius-xl`, `--radius-full` aus dem Code entfernen (jetzt je 4 px, damit nichts rund bleibt) und Komponenten auf die Radienregel (Abschnitt 4) prüfen, v. a. Avatare, Chips, Rail, Pfeile.

Nicht geprüft: Safari und iOS (Snap mit hohen Stapeln, Autoplay, Safe-Area), echte Touch-Geräte, VoiceOver und TalkBack (nur Struktur und Namen), `prefers-contrast` und Skins Warm und Kontrast optisch in den Ansichten (nur per Token-Test), Verhalten bei sehr vielen Beiträgen (Prototyp hat 17), Datenschutz-Verhalten von Wiedergabe-Statistik (unverändert). Die Demo-Clips sind unter einer Sekunde lang und laufen zur Ansicht mit 0,2-facher Geschwindigkeit (`?real=1` für Original).

## 16. Umsetzungshinweise (Auswahl)

1. `m5-tokens.css` nach `apps/web/src/styles/tokens.css` übernehmen (Reihenfolge der Blöcke beibehalten); `tokens-contrast.test.ts` läuft unverändert.
2. Gemeinsame Bausteine zuerst: `Button`, `IconButton` (mit Tooltip), `Segment`, `Pill`, `Panel`, `PageHeader`, `ActionRow`, `AccountMenu`, `SearchField`, `CollectionCard`. Der Prototyp (`m5.css` Abschnitte "Buttons", "Segment", "Shell", "Feed", "Verwaltung") ist die Referenz für Maße.
3. `AppShell`: Kopfzeile ergänzen (Suche, Sprache und Theme ab 1200, Konto), `AdminLayout`: Textleiste ab 768, untere Leiste mit fünf Plätzen, `NewSheet` aus "+" und Nav-Button.
4. Feed: Rail entfernen, Player-Leiste (Pause, Ton, Tempo) in `FeedVideo`, Aktionszeile als eigene Komponente für alle Typen; Reel-Bühne nach P5; Feed-Hintergrund und Tab-Leiste auf `--bg` und `--border`.
5. Admin-Listen: Textlinks durch Icon-Buttons ersetzen (feste Plätze, P11), Tooltips über das gemeinsame Element.
6. Dashboard als neue Seite `/admin`; `/admin/more` bleibt als mobile Liste; Einstellungen als Reiterseite.

## Profilbild (eine Quelle)

Ein einziges Profilbild (Einstellungen, Reiter Profil, neben Name, Bio und Links) speist alle Avatare: Profilkopf (96 px), Mini-Zeile, Konto-Menue oben rechts, Byline der Tweets. Ohne Bild: Initialen auf Akzentgrund. Kein zweites Bild, keine getrennte Einstellung.
