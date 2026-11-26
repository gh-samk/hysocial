> **Ersetzt durch [m5-spec.md](m5-spec.md) (Stand 2026-11-26).** Was dort nicht geändert wird, gilt aus dieser Datei weiter (Feed-Verhalten Abschnitt 7, Barrierefreiheit Abschnitt 8, Tempo 6.15, Sheets 6.14, Podcast-Player 6.9). Der Rest bleibt als Verlauf stehen.

# M4: Mobil-erste Feed-App (Design-Spezifikation)

Status: Entwurf zur Freigabe durch Samuel (Runde 2, Stand 2026-11-25). Quelle der Wahrheit nach Freigabe. Dazu gehören `m4-tokens.css` (ersetzt `apps/web/src/styles/tokens.css`), `copy.de.json` und `copy.en.json` (nur neue Schlüssel, bestehende unverändert) und der klickbare Prototyp `prototype/index.html`. Der Prototyp ist die verbindliche Anschauung für Abstände, Zustände und Verhalten; bei Widerspruch gilt diese Datei.

## Änderungsprotokoll

**2026-11-25, Runde 2 (Änderungswünsche Samuel).** Veraltete Passagen sind ersetzt, nicht ergänzt.

| # | Änderung | Wo in dieser Datei |
|---|---|---|
| 1 | Filter-Chips nur mit Symbol (Tooltip bei Hover und Tastaturfokus, `aria-label` bleibt); aktiver Chip zeigt Symbol und Wort (Touch). "Alles" = `layout-grid`. Symboltabelle für alle Typen. Gilt auch für die Feed-Chips. | 5.1, 5.2, 6.3, 3.7, 8 |
| 2 | Strikte Formate: Video immer 16:9, Reel immer 9:16, auch Kachel, Anzeige, klein und Vollbild (Letterbox statt Beschnitt). Mosaik von Grid mit Spans auf Justified-Zeilen umgestellt. Videos-Feed = 16:9-Karten untereinander mit Titel in voller Breite. "Alles" ist dazu konsistent (Videos dort ebenfalls 16:9-Karten). | 5.1, 5.2, 6.4, 6.7, 6.8, 7 |
| 3 | Podcast: kein Banner mehr. Podcast-Seite mit Cover 1:1 und Folgenliste, jede Folge mit Cover 1:1, Fallback auf das Podcast-Cover. Voller Player (Start, Pause, Stopp, 15 s zurück, 30 s vor, Tempo, Fortschritt mit Zeit) mobil und Desktop, alle Zustände. | 5.7, 6.9, 12 |
| 4 | Tempo 0,5 bis 2,0 (7 Stufen) auch bei Video und Reel, gleiche Bedienung wie im Podcast. Platz: fünfter Knopf oben in der Rail bzw. in der Videokarte unter dem Player. Kürzel `<` und `>` nur mit Fokus im Feed. | 5.2, 6.15, 7 |
| 5 | Teilen = Pfeil `share-3` statt drei verbundener Punkte, überall. Tab "Mehr" von drei Punkten auf `menu-2` (drei Striche). | 3.7, 4, 6.12 |
| 6 | Folgeänderungen: Tab-Reihenfolge im Mosaik entspricht jetzt der Optik (`dense` entfällt); neue Medien-Fehlerfarbe `--on-media-danger`; Mosaik-Tokens `--mosaic-b`, `--mosaic-cap` ersetzen `--mosaic-cols`; Textlinks (Tags, Datum) mit 44-px-Trefferfläche. | 3.3, 5.1, 14 |


Design Read: Mobile-first Feed-App für Besucher einer persönlichen Medienseite (Smartphone zuerst, dann Tablet), Sprache wie YouTube Shorts, TikTok, Instagram und Threads, Charakter ruhig und ohne Druck. Regler: Variance 5, Motion 4, Density 4 (Mosaik dicht, alles andere luftig). Kein Katalog-Look, keine Zähler.

Abweichungen von Skill-Empfehlungen (Projekt gewinnt):

| Skill-Vorschlag | Entscheidung | Grund |
|---|---|---|
| `ui-ux-pro-max`: Webfonts, Glas-Effekte, Shimmer-Skeleton | Systemschrift, keine Glasflächen, Poster statt Shimmer | DSGVO (kein Fontabruf), Projektlinie "ruhig", Doherty (echtes Bild früher als Platzhalter) |
| `design-taste`: Inter/Geist, 3 Spalten-Heros, Marquee | Systemschrift (`system-ui`), eine Mosaik-Komposition | Keine Webfont-Downloads |
| `ux-laws`: Hick "wenige Optionen" gegen Feed-Aktionen | Rail mit 5 Aktionen (Tempo, Ton, Pause, Teilen, Info), keine Zähler | Pause ist für WCAG 2.2.2 nötig (siehe 8), Tempo wurde ausdrücklich gewünscht und steht am entlegensten Ende (Fitts) |
| `impeccable`: Mikro-Interaktionen "großzügig" | nur transform und opacity, Dauern 100 bis 280 ms | M0-Regel bleibt |

## 1. Verbindliche Produktentscheidungen

1. Smartphone zuerst, danach Tablet, dann Desktop. Vertikaler Feed: Reels als 9:16-Vollbild-Folien, Videos als 16:9-Karten, dazwischen Bilder, Gedanken und Podcasts als Karten.
2. Startseite ist ein vollflächiges Mosaik (alles gemischt, jede Kachel in ihrem festen Format) mit kompaktem Profilkopf und Filter-Chips. Kachel öffnet den Feed an dieser Stelle, Podcast-Kachel die Podcast-Seite.
3. Autoplay stumm ab mehr als 50 % Sichtbarkeit (Reel-Folie oder Videokarte, höchstens eines zurzeit), Tippen schaltet den Ton, kein Dauerloop (am Ende Pause plus Replay-Symbol), kein automatischer Wechsel zum nächsten Beitrag. Podcasts starten nie von selbst.
4. Instanz-Schalter "Autoplay" (Standard an). `prefers-reduced-motion: reduce` und Datensparmodus (`navigator.connection.saveData`): nie Autoplay, Poster und Abspielsymbol.
5. Gedanken (höchstens 200 Unicode-Codepunkte, `/notes`, `/n/<id>`) als eigener Tab und im gemischten Feed; per Instanz-Einstellung komplett abschaltbar (Tab, Feed-Einträge, Mosaik-Kacheln, Chips, Routen 404, Daten bleiben).
6. Chronologisch, kein Algorithmus, keine Likes, Kommentare, Follower, Zähler, kein Tracking, kein Wraparound.
7. Verwaltung mobil-first: untere AdminBar mit "+"-Sheet (Foto oder Video, Kurzbeitrag, Podcast-Folge).

## 2. Designprinzipien und zuständige UX-Gesetze

| Entscheidung | Gesetz | Begründung (beobachtbar) |
|---|---|---|
| Untere Tab-Leiste mit 4 Einträgen (Start, Feed, Gedanken, Mehr) | Jakob, Hick, Miller | Gleiches Muster wie Instagram, YouTube, Threads. 4 Einträge liegen weit unter der Grenze von 5 (Material). |
| Tab-Leiste und Feed-Aktionsleiste in Daumenzone, 48 px Ziele | Fitts | Untere Bildschirmhälfte ist mit einer Hand erreichbar. Mindestgröße 44 px, im Feed 48 px, 8 px Abstand. |
| Ein Akzent (Petrol): aktiver Tab, "+", Primärbutton, Links, Fokus | von Restorff | Der Akzent ist selten, deshalb fällt die eine Hauptaktion pro Ansicht auf. Aktive Chips sind neutral invertiert, nicht Petrol. |
| "Start" ganz links, "Mehr" ganz rechts, "+" in der Mitte der AdminBar | Serial Position | Erstes und letztes Element bleiben haften, die Mitte trägt die Hauptaktion. |
| Titel, Beschreibung und Tags als eine Gruppe unten links, Aktionen als eine Gruppe rechts | Proximity | Zusammengehörendes steht eng, die Gruppen sind klar getrennt (16 px gegen 4 px). |
| Beschreibung auf 2 Zeilen, Rest im Info-Sheet | Hick, Miller | Weniger Text pro Bildschirm, Details auf Wunsch. |
| Poster sofort, kein Shimmer, Videos der Nachbarn vorladen | Doherty | Rückmeldung unter 100 ms, Wechsel unter 400 ms. Ein echtes Bild liest sich schneller als ein Platzhalter. |
| Ton, Autoplay-Regeln und Link-Teilen vom System übernehmen (Web Share API, globaler Ton-Zustand) | Tesler | Komplexität trägt das System, nicht der Besucher. |
| Eigener Endzustand "Du bist am Ende." mit "Nach oben" und "Zur Startseite" | Peak-End | Ein klares, freundliches Ende statt Endlosschleife. |
| Kachel öffnet Feed an dieser Stelle, Deep-Link je Beitrag | Jakob | Erwartung aus Instagram (Raster zu Detail). |
| Filter-Chips nur mit Symbol, aktiver Chip mit Symbol und Wort, Tooltip bei Hover und Fokus | Hick, Fitts, Jakob | Weniger Wörter pro Zeile, alle sechs Chips passen ohne Scrollen auf 390 px. Symbole folgen den Erwartungen aus Instagram, YouTube und Podcast-Apps. Der aktive Chip ist auch auf Touch (kein Hover) benannt. |
| Tempo als fünfter Knopf oben in der Rail, nicht neu verteilt | Fitts, Hick | Die vier gewohnten Knöpfe behalten ihre Position (Muskelgedächtnis), das selten genutzte Tempo liegt am weitesten vom Daumen. Mehr als sieben Auswahlstufen liegen hinter einem Tipp (Sheet) statt als Reihe in der Rail. |
| Ein Tempo-Sheet mit denselben sieben Stufen für Video, Reel und Podcast | Jakob, Tesler | Eine Bedienung, ein Muster (YouTube, Podcast-Apps zeigen ebenfalls "1x" und eine Liste). Das System merkt sich den Wert bis zum Neuladen. |
| Video immer 16:9, Reel immer 9:16, Podcast-Cover immer 1:1 | Jakob | Ein Format je Typ, überall gleich: Kachel, Feed, Vollbild. Der Besucher lernt die Form als Typ-Signal (Reel hochkant, Video quer) ohne Badge. |
| Folge ohne Cover erbt das Podcast-Cover | Tesler | Die Inhaberin muss nichts pflegen, die Liste hat nie ein Loch. |

Zielkonflikte, bewusst entschieden: (a) Hick gegen Barrierefreiheit: die Pause-Taste bleibt in der Rail, obwohl die Wireframes nur Ton, Teilen und Info zeigen (WCAG 2.2.2 gewinnt). (b) Fitts gegen Dichte: 44-px-Fortschrittsleiste als Greifzone, sichtbar nur 3 px; die Aktionen rücken dafür 44 px über den Rand. (c) Jakob gegen Originalität: Schnellwechsel per Wischen ist ausschließlich natives Scrollen, keine eigene Gestenlogik. (d) Hick gegen Wunsch "Tempo bei Video": die Rail wächst von 4 auf 5 Knöpfe (innerhalb Miller), Auswahl liegt dafür hinter einem Tipp. (e) Format gegen Vollbild: Ein Reel füllt nicht jedes Telefon aus (Geräte sind schmaler als 9:16, die Tab-Leiste kostet Höhe); es bleibt exakt 9:16 und lässt oben und unten Rand in `--media-bg`, in dem die Chips liegen, statt zu beschneiden.

## 3. Token-Set

Quelle: `docs/design/m4-tokens.css`. Regeln aus `tokens-contrast.test.ts` sind eingehalten (geprüft: 183 Tests grün gegen diese Datei, siehe 14): Farb-Tokens nur 6-stellige Hex, gleiche Selektoren wie bisher (`:root`, `:root[data-theme="light"]`, `[data-skin="standard"]`, System-Dunkel `:root:not([data-theme="light"])`, erzwungen `:root[data-theme="dark"]`), Skins überschreiben nur Farben. Alles Nicht-Hex (rgb(), Längen, Zeiten, Schatten) darf in jedem Block stehen.

### 3.1 Palette (Standard, Petrol)

Charakter: kühles Off-White und Off-Black (kein Beige, kein Messing, kein reines Schwarz oder Weiß außer im Skin "kontrast"), genau ein Akzent.

| Token | Standard hell | Standard dunkel |
|---|---|---|
| `--bg` | `#f4f6f6` | `#0e1112` |
| `--surface` | `#fcfdfd` | `#171b1c` |
| `--sunken` | `#e6eaea` | `#0a0c0d` |
| `--text` | `#161a1b` | `#e8edee` |
| `--text-muted` | `#454f51` | `#9aa6a8` |
| `--accent` | `#00606b` | `#4cc1cd` |
| `--accent-hover` | `#00464f` | `#7bd3dc` |
| `--on-accent` | `#fcfdfd` | `#06181b` |
| `--border` | `#d8dede` | `#262d2f` |
| `--border-strong` | `#6b7779` | `#6f7c7e` |
| `--danger` | `#a32a1e` | `#f2998e` |
| `--danger-bg` | `#fbeded` | `#2e1b1a` |
| `--success` | `#1f6a3f` | `#8fcba3` |
| `--success-bg` | `#e8f4ec` | `#16241b` |
| `--warning` | `#7a5200` | `#e3b65c` |
| `--warning-bg` | `#faf1dc` | `#2a2312` |
| `--focus-ring` | `#00606b` | `#4cc1cd` |

Rollen: `--bg` Grund, `--surface` Sheets, Listen und Karten, `--sunken` Chips (inaktiv), Textkachel-Rand, leere Flächen. `--border` ist rein dekorativ (Trenner), `--border-strong` für Eingabefelder und Schalter (UI mindestens 3:1). Rot nur für Fehler und Zeichenüberschreitung.

### 3.2 Kontrastnachweis

Formel (WCAG 2.x): relative Luminanz `L = 0,2126 R + 0,7152 G + 0,0722 B` mit `c <= 0,03928 ? c / 12,92 : ((c + 0,055) / 1,055)^2,4` je Kanal (c = Kanalwert / 255); Kontrast `(L1 + 0,05) / (L2 + 0,05)` mit der helleren Farbe als L1. Alle 30 Paare aus `tokens-contrast.test.ts` je Skin und Modus bestehen (Text, Text gedämpft, Akzent auf bg/surface/sunken mindestens 4,5; Rand, Fokusring mindestens 3; `on-accent` auf Akzent und Hover; Status auf bg, surface und eigenem Hintergrund). Auswahl der Messwerte:

| Paar | Standard hell | Standard dunkel | Warm hell | Warm dunkel | Kontrast hell | Kontrast dunkel |
|---|---|---|---|---|---|---|
| `text` auf `bg` | 16,2 | 16,1 | 15,6 | 15,6 | 21,0 | 21,0 |
| `text-muted` auf `bg` | 7,8 | 7,6 | 7,5 | 8,0 | 12,6 | 14,2 |
| `text-muted` auf `sunken` | 7,0 | 7,8 | 6,6 | 8,3 | 10,7 | 11,7 |
| `accent` auf `bg` | 6,7 | 8,9 | 5,8 | 9,0 | 9,1 | 13,8 |
| `accent` auf `sunken` | 6,0 | 9,2 | 5,1 | 9,4 | 7,7 | 11,4 |
| `accent-hover` auf `bg` | 9,7 | 11,0 | 7,9 | 11,1 | 12,8 | 16,3 |
| `on-accent` auf `accent` | 7,1 | 8,5 | 6,2 | 8,5 | 9,0 | 13,8 |
| `border-strong` auf `sunken` | 3,8 | 4,5 | 3,9 | 4,9 | 7,5 | 8,0 |
| `focus-ring` auf `bg` | 6,7 | 8,9 | 5,8 | 9,0 | 9,1 | 15,2 |

Nicht von Tests erfasst, hier gerechnet (Medienfläche ist unabhängig von Skin und Modus, siehe 3.3):

| Paar | Rechnung | Ergebnis |
|---|---|---|
| Weißer Text auf Chip `rgb(0 0 0 / 0,62)` über reinweißem Video | Hintergrund 255 x 0,38 = 97, L = 0,120 | 6,2:1 (Grenze 4,5) |
| Weißes Icon auf Rail-Button `rgb(0 0 0 / 0,5)` über reinweißem Video | 127, L = 0,212 | 4,0:1 (Grenze UI 3) |
| Weißer Titeltext auf Verlauf unten, Alpha mindestens 0,6 bis 14 rem Höhe, über reinweißem Video | 102, L = 0,133 | 5,7:1 (Grenze 4,5) |
| `--on-media-muted` (weiß 88 %) auf `--media-surface` `rgb(22 26 27)` | Mischung ca. 225, Kontrast zu 22 | über 12:1 |
| Tempo-Knopf mit Text "1×" (weiß, 15 px fett) auf `--media-chip-bg` über reinweißem Video | wie Chip, Hintergrund 97 | 6,2:1 (Text, Grenze 4,5) |
| `--on-media-danger` `rgb(255 176 168)` (Fehlertext im Player auf der Medienfläche) auf `--media-surface` | L = 0,55 gegen 0,01 | über 10:1 |
| Tooltip: `--bg` auf `--text` (Standard hell, dunkel) bzw. `rgb(14 18 19)` auf Weiß (Medienvariante) | wie `text` auf `bg` | 16,2 / 16,1 bzw. über 17:1 |

Fortschrittsleiste (Füllung weiß auf Spur weiß 30 %) ist UI mit Zusatzinformation (Zeit steht als `aria-valuetext`); Kontrast Füllung zu Spur über dunklem Verlauf über 3:1.

### 3.3 Medienfläche (Feed ist immer dunkel)

Der Feed folgt nicht Hell oder Dunkel, er ist "Kino": dunkler Grund, weiße Schrift. Tokens (alle Nicht-Hex, überall gleich): `--media-bg rgb(9 11 12)`, `--on-media rgb(255 255 255)`, `--on-media-muted` 88 %, `--media-surface rgb(22 26 27)` (Karten im Stapel), `--media-border` weiß 14 %, `--media-chip-bg` schwarz 62 %, `--on-media-danger` `rgb(255 176 168)` (Fehlertext auf der Medienfläche), `--media-btn-bg` schwarz 50 %, `--media-scrim-bottom` (Verlauf 0,8 bei 0, 0,6 bei 14 rem, 0 bei 100 % der Verlaufshöhe `min(60 %, 24 rem)`), `--media-scrim-top`, `--progress-h 3px`, `--progress-track`, `--progress-fill`. Die Tab-Leiste im Feed nutzt `--media-bg` (nahtlos), sonst `--surface`. Fokusring auf Medienfläche: 3 px `--on-media` plus 2 px dunkler Spalt (`box-shadow`), damit er über jedem Bild sichtbar bleibt.

### 3.4 Skins (alle drei bleiben, neu definiert)

Gleiche Namen, gleiche Selektoren, nur Farben. Standard ist oben. Alle Skins gibt es in Hell und Dunkel.

| Skin | Beschreibung (theme.*Help bleibt, Text passt) | Akzent hell / dunkel |
|---|---|---|
| `standard` | Ruhiges Petrol auf kühlem Off-White | `#00606b` / `#4cc1cd` |
| `warm` | Terrakotta auf warmem Grau (nicht Sand, kein Beige): `bg #f7f4f2`, `surface #fdfcfb`, `sunken #ebe6e3`, `text #201b18`, `text-muted #584d47`, `border #ddd5d0`, `border-strong #7d6e66`; dunkel `bg #151210`, `surface #1f1a17`, `sunken #0f0c0b`, `text #f1e9e4`, `text-muted #b5a79f`, `border #332b27`, `border-strong #8c7d74` | `#a4401a` (Hover `#862f10`) / `#f0a27c` (Hover `#f5bb9e`, `on-accent #2a1308`) |
| `kontrast` | Reines Schwarz und Weiß (bewusst, Barrierefreiheit vor Geschmack), dunkles Petrol: hell `bg #ffffff`, `sunken #ececec`, `text #000000`, `text-muted #333333`, `border #6e6e6e`, `border-strong #4a4a4a`, Status auf Weiß; dunkel `bg #000000`, `surface #0a0a0a`, `sunken #1a1a1a`, `text #ffffff`, `text-muted #d4d4d4`, `border #8a8a8a`, `border-strong #b0b0b0`, Fokus `#ffd84d` | `#00505a` (Hover `#003840`) / `#7fe0ea` (Hover `#aeeef4`) |

Alle Zahlen stehen vollständig in `m4-tokens.css` (maßgeblich). Im Skin `kontrast` bleiben Mosaik-Fugen und Chips über `--border-strong` sichtbar; die Medienfläche ist unverändert dunkel.

### 3.5 Typografie

Systemschrift, keine Webfonts (DSGVO, null Netzwerk): `--font-sans: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif`. `--font-serif` bleibt nur als Übergangs-Token definiert; M4 setzt alle Überschriften in Sans. Titel straff, Fließtext normal:

| Token | Wert | Einsatz |
|---|---|---|
| `--text-xs` | 13 px | Meta, Dauer, Tab-Beschriftung (Mobil) |
| `--text-sm` | 15 px | Beschreibung, Chips, Textkachel, Aktionstexte |
| `--text-base` | 16 px | Fließtext, Eingaben (nie kleiner, iOS-Zoom) |
| `--text-lg` | 19 px | Titel im Feed, Gedanke im Feed, Abschnitts-Sheet-Titel |
| `--text-xl` | 24 px | Sheet-Titel, Profilname, Endzustand |
| `--text-2xl` | 28 bis 40 px | Seitentitel (`clamp`) |
| `--text-note` | 22 bis 30 px | Gedanke auf der Einzelseite `/n/<id>` |

Laufweite: `--tracking-tight -0.022em` (ab 19 px und fett), `--tracking-snug -0.011em` (Body, Chips), `--tracking-label 0.01em` (kleine Beschriftungen). Gewichte 400, 500, 600, 700 (`--weight-*`). Zeilenhöhe: Titel 1,15 bis 1,35, Body 1,5. Zahlen (Dauer, Zähler, Zeit) mit `font-variant-numeric: tabular-nums`. Umbruch: `overflow-wrap: anywhere` für Titel und Gedanken, `white-space: pre-line` für Gedanken. Respekt vor Systemschriftgröße: `font-size` in rem, Layout bricht bei 200 % Zoom nicht (Tab-Beschriftung umbricht nicht, sondern kürzt mit Ellipse nur bei Extremfall, Name bleibt per `aria-label` ungekürzt).

### 3.6 Abstände, Radien, Schatten, Bewegung

- Abstand: 4er-Raster (`--space-1` 4 px bis `--space-9`), Gutter 16 px (Mobil), 32 (ab 768), 48 (ab 1024). Mosaikfuge 2 px mobil (randlos), 6 px ab 768.
- Radien, eine Regel: Chips, Buttons, Tab-Anzeiger, Avatare = `--radius-full`; Kacheln und Karten = `--radius-md` (14) erst ab 768, mobil 0 (randlos); Eingaben = `--radius-sm` (10); Sheets oben = `--radius-xl` (28), Desktop-Dialog `--radius-lg` (20). Sonst nichts.
- Schatten (getönt, nie reines Schwarz auf Hell): `--shadow-1`, `--shadow-2` (nur "+"-Button und Dialog), `--shadow-sheet`.
- Bewegung: nur `transform` und `opacity`. Kurven `--ease-out cubic-bezier(.23,1,.32,1)`, `--ease-drawer cubic-bezier(.32,.72,0,1)` für Sheets. Dauern `--dur-press 100 ms` (Druck), `--dur-fast 120`, `--dur-base 180`, `--dur-slow 240`, `--dur-sheet 280` (Auf), Zu = `--dur-base`. Druckzustand: `scale(0.97 bis 0.92)`. Keine Animation auf Tastaturaktionen (Feed-Wechsel per Tastatur springt sofort). Nie `transition: all`. Eintrittsanimationen für Mosaik und Listen: keine.
- `prefers-reduced-motion: reduce`: alle `--dur-*` werden 0,01 ms (Prototyp: `.rm`), Sheets erscheinen sofort, Autoplay aus, Scroll-Sprünge ohne `smooth`. Opacity-Wechsel als Einblendung sind dann ebenfalls sofort.
- Ebenen: `--z-feed-ui 5` (Chips, Pfeile im Feed), `--z-nav 10`, `--z-overlay 40` (Sheets nutzen die Top-Layer des nativen `<dialog>`), `--z-toast 100`.

### 3.7 Symbole (Tabler, outline, Strich 2 px, 24 px)

Alle Pfade im Prototyp sind unverändert aus `@tabler/icons` 3.34.0 (MIT, `icons/outline/<name>.svg`) übernommen; nichts ist von Hand gezeichnet. Kein Symbol stammt aus einer anderen Quelle. Die in dieser Runde neuen Symbole wurden gegen die Quelle verifiziert, die übrigen stammen aus Runde 1 und tragen dort denselben Nachweis. Sprite lokal in `app.html`, keine Laufzeit-Abhängigkeit (DSGVO).

| Rolle | Tabler-Name | Einsatz | Begründung, Alternative |
|---|---|---|---|
| Alles | `layout-grid` | Chip Start, Chip Feed | Alles ist gemischt und die Startansicht selbst ein Raster, das Symbol sagt "alles auf einmal" (4 Felder). Alternative: `stack-2` (Stapel von Schichten, sagt "gemischt" ohne Rasterbezug; im Feed passender, auf Start weniger). Empfehlung bleibt `layout-grid`, weil es auf beiden Chips dieselbe Bedeutung trägt. |
| Bilder | `photo` | Chip, Neu-Sheet | Gängig (Galerie-Apps). |
| Reels | `movie` | Chip | Filmstreifen, wörtlich "Filmrolle". Alternative: `device-mobile` (hochkantes Gerät; als Reel lesbar, aber auch als "Mobil"). |
| Videos | `video` | Chip | Kamera quer, unterscheidet sich klar vom Filmstreifen. Alternative: `player-play`, aber das ist das Abspielsymbol. |
| Podcasts | `microphone` | Chip, Neu-Sheet | Standard für Podcasts. Kopfhörer (`headphones`) bleibt der Dauer-Pille der Podcast-Kachel vorbehalten. |
| Gedanken | `message-circle` | Chip, Tab, Compose | Sprechblase wie Threads. |
| Teilen | `share-3` | Rail, Karten, Gedanken, Profilkopf, Podcast-Seite, AdminBar | Gefüllter Vorwärtspfeil wie bei YouTube und Android, als Teilen allgemein gelernt. Alternative `arrow-forward-up` (geschwungener Pfeil) wird in Mail als "Weiterleiten" gelesen. Ersetzt die drei verbundenen Punkte (`share`) überall. |
| Mehr (Tab) | `menu-2` | Tab "Mehr", AdminBar "Mehr" | Drei Striche mit Beschriftung "Mehr". Ein Überlauf-Menü (Aktionen hinter Punkten) gibt es nirgends. Falls es nötig wird: `dots-vertical` plus sichtbarer Text oder `aria-label` "Weitere Aktionen" (`notes.moreActions`), nie als Teilen. |
| Abspielen, Pause, Stopp | `player-play`, `player-pause`, `player-stop` | Rail, Player | Stopp ist ein Quadrat, klar von Pause getrennt. |
| 15 s zurück, 30 s vor | `rewind-backward-15`, `rewind-forward-30` | Player | Tabler liefert die Zahlen im Symbol, Beschriftung steht zusätzlich im `aria-label`. |
| Wiederholen | `refresh` | Replay am Ende | |
| Ton | `volume`, `volume-off` | Rail, Karte | |
| Tempo | Text `1×`, `1,5×` (kein Symbol) | Rail, Karte, Player | Zeigt den aktuellen Wert, ist ohne Lernen lesbar (Tabler `gauge` zeigt den Wert nicht). Ring 2 px, sobald der Wert ungleich 1 ist (nicht nur Farbe). |
| Info, Schließen | `info-circle`, `x` | | |


## 4. App-Shell

Ein `<nav>` (Landmark, `aria-label` `shell.navLabel`) ändert nur Position und Darstellung, nicht den Inhalt (Jakob, Navigationskonsistenz). Ein `<main id="main" tabindex="-1">`, Skip-Link `app.skipToContent` zuerst.

| Breite | Navigation | Inhalt | Rechts |
|---|---|---|---|
| bis 767 (375 Referenz) | Untere Tab-Leiste, `--tabbar-h` 56 px plus `--safe-bottom`, 4 gleich breite Ziele, Icon 24 px, Text `--text-xs` darunter | volle Breite, `padding-bottom` = Leistenhöhe | keine |
| 768 bis 1023 | Icon-Leiste links, `--rail-w` 72 px, Icon plus Text darunter, vertikal zentriert | Platz rechts der Leiste; Feed als mittige 9:16-Karte volle Höhe | keine |
| ab 1024 (1280 Referenz) | Icon- und Textleiste links, `--nav-w` 232 px: Wortmarke oben, Einträge, Fußhinweis `home.footerNote` | mittlere Spalte; Feed als 9:16-Karte mit Abstand 16 px, max. `--feed-col` 30 rem | rechte Spalte `--aside-w` 272 px: Über, Sammlungen, Tags |

- Einträge: Start (Haus), Feed (Play), Gedanken (Sprechblase, nur wenn aktiv), Mehr (drei Striche, `menu-2`, mit sichtbarer Beschriftung; Punkte sind für kein Menü und kein Teilen mehr im Einsatz). Aktiv: `aria-current="page"`, Fettdruck und Akzent-Pille hinter dem Icon (nicht nur Farbe). Zustände: default, hover (nur `(hover: hover) and (pointer: fine)`, 8 % Text-Tint), focus-visible (3 px Ring, 2 px Abstand), active (Icon `scale(0.94)`), disabled gibt es nicht (Eintrag fehlt statt gesperrt, außer "Kurzbeitrag" im Neu-Sheet, siehe 6.6).
- Gedanken aus: Tab entfällt, 3 Einträge, gleiche Breite pro Ziel. Direktaufruf `/notes` liefert 404-Seite (`notes.disabledTitle`, `notes.disabledBody`).
- Safe-Area: `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">` (fehlte im alten Prototyp). Leiste: `padding-bottom: env(safe-area-inset-bottom)`; Profilkopf und Feed-Chips oben: `padding-top: env(safe-area-inset-top)`; seitlich `safe-area-inset-left/right` in Querformat.
- Höhen: `100dvh`, nie `100vh`. Feed-Ansicht `position: fixed; inset: 0 var(--r) var(--bar) var(--l)`; Slides `height: 100%` des Containers (damit Adressleisten-Wechsel keinen Sprung erzeugen).
- Zielgrößen: jede Interaktion mindestens 44 x 44 px (`--tap`), Rail-Buttons 48 px (`--tap-lg`), Chips mindestens 44 x 44 px (Pille 36 px hoch sichtbar, Rest Trefferfläche, auch inaktiv nur mit Symbol), Abstand zwischen Zielen mindestens 8 px.
- Tab-Reihenfolge: Skip-Link, Navigation (steht in allen Breiten zuerst im DOM, damit die Reihenfolge überall gleich ist), Inhalt, Inhalt, rechte Spalte.

## 5. Ansichten und Zustände

Allgemein: laden = das Poster oder ein ruhiges `--sunken`-Feld, kein Shimmer, kein Spinner unter 300 ms; Fehler = Text plus "Erneut versuchen" (`app.retry`); leer = Titel plus Hinweis, kein Bild; Ende = ruhiger Satz. Alle Texte stehen in `copy.*.json`.

### 5.1 Start `/`

Aufbau von oben: Profilkopf (Avatar 56 px rund, Instanzname `--text-xl` fett, Bio 2 Zeilen `--text-muted`, rechts Teilen-Icon 44 px), Filter-Chips (klebend oben, `position: sticky`), Mosaik. Kein Banner, keine Zähler.

- Chips: `Alles, Bilder, Reels, Videos, Podcasts, Gedanken` (Gedanken nur wenn aktiv), jeder **nur mit Symbol** (Tabelle in 3.7). Inaktiv: Ziel 44 x 44 px, Pille 44 x 36 mit Symbol 24 px auf `--sunken`. Aktiv: die Pille wächst um das Wort (`--text-sm`, medium) und ist invertiert (Text auf `--text`), `aria-pressed="true"`. Samuels Vorschlag (aktiver Chip mit Wort) ist übernommen: Touch kennt kein Hover, der aktive Chip erklärt sich selbst, die übrigen sind aus dem Symbol und dem gewählten Zustand lernbar. Verworfen: Wort unter jedem Symbol (wieder eine Wortleiste), Long-Press-Tooltip (nicht entdeckbar, kollidiert mit dem Systemmenü). Jeder Chip trägt immer `aria-label` mit dem Wort (`mosaic.chip*`, `stream.chip*`); der Tooltip zeigt dasselbe Wort, keine eigenen Texte. Tooltip: ein gemeinsames Element (`role="tooltip"`, `--text` auf `--bg`, `--text-xs`) unter dem Chip; erscheint bei Maus-Hover nach 350 ms (nur `pointerType: mouse`) und bei Tastaturfokus (`:focus-visible`) sofort, nicht auf Touch und nicht auf dem aktiven Chip; Escape schließt, der Zeiger darf auf den Tooltip wechseln, er verschwindet erst nach 120 ms (WCAG 1.4.13: schließbar, überfahrbar, bleibt); ein zweiter Tooltip innerhalb von 600 ms erscheint ohne Verzögerung und ohne Animation, sonst `opacity` und `scale(0.97 -> 1)` in 120 ms. Breite: sechs Chips = 6 x 44 + 5 x 4 px plus aktives Wort (ca. 72 px) = ca. 356 px, passt auf 375 bis 390 px ohne Scrollen; die Leiste scrollt weiter horizontal ohne Balken, wenn Wort oder Zoom mehr brauchen (z. B. aktiv "Podcasts" auf 375 px). Filter ändert nur die Liste, nicht die URL.
- Mosaik: `<ul aria-label="mosaic.listLabel">`, Justified-Zeilen per Flexbox (`flex-wrap`), Fuge `--mosaic-gap`. Jede Kachel hat ihr **festes Seitenverhältnis** `--r` (Breite durch Höhe): Reel 9:16 (0,5625), Video 16:9 (1,7778), Bild 1:1, Podcast 1:1, Gedanke 1:1 (bis 70 Zeichen) oder 2:1 (länger). `--r` steht als Inline-Variable am `<li>`; `aspect-ratio: var(--r)`, `flex: calc(var(--r) * 1000) 1 calc(var(--r) * var(--mosaic-b))`. Breite proportional zu `--r` ergibt je Zeile gleiche Höhe, jede Kachel behält ihr Format exakt (gemessen 0,563 / 1,778 / 1,000 / 2,000 auf 390 und 1280 px). Basishöhe `--mosaic-b` 7 rem mobil, 9,5 rem ab 768, die Zeilenhöhe liegt damit zwischen 1 und ca. 1,7 Mal Basis. Letzte Zeile und Einzelkacheln sind auf `--mosaic-cap` (2) Mal Basishöhe begrenzt (`max-width`), damit ein einzelnes Reel nicht 693 px hoch wird; die Zeile bleibt dann links bündig und rechts leer. Ersetzt das 3-Spalten-Grid mit Spans (dort wurde ein Reel 1x2 = 1:2 statt 9:16).
- Kachelinhalt: Bild füllt (`object-fit: cover` im Format 1:1), Reel (9:16) und Video (16:9) zeigen das erste Bild im eigenen Format (Quelle weicht ab: Letterbox mit `contain` ist im Feed Pflicht, in der Kachel genügt das Poster im richtigen Format), unten links Dauer-Pille (Dreieck plus `0:23`, `--text-xs`, tabular, `aria-hidden`; Name und Dauer stehen im `aria-label`). Podcast: Cover 1:1 (Folgen-Cover, sonst Podcast-Cover) plus Kopfhörer-Pille mit Dauer. Gedanke: Text auf `--surface` mit 1 px `--border`, bis 5 Zeilen, Ellipse. Keine Typ-Badges, keine Zähler.
- Reihenfolge: DOM = chronologisch, neueste zuerst, und die Optik folgt genau dieser Reihenfolge (Flexzeilen füllen von links nach rechts, kein `dense`). Tab-Reihenfolge und Optik stimmen damit überein; der frühere Kompromiss mit `grid-auto-flow: dense` entfällt.
- Kachel: `<a href="/feed/<id>">` (Reel, Video, Bild, Gedanke öffnen den Feed an dieser Stelle), Podcast-Kachel `<a href="/podcast/<id>">` (Podcast-Seite mit geöffneter Folge, siehe 5.7). Hover (Maus): 92 % Opacity. Active: `scale(0.98)`. Focus-visible: 3 px Ring mit 2 px Abstand und `z-index: 1` über Nachbarn.
- Nachladen: Cursor-basiert per `IntersectionObserver` auf einem Sentinel 1,5 Bildschirme vor dem Ende; Fallback ohne JS: Link `mosaic.loadMore` (`?cursor=`). Ansage `mosaic.loadedAnnounce` (`aria-live="polite"`), Fehler `mosaic.loadMoreError` mit Retry, Ende `mosaic.end`.
- Zustände: leer (`mosaic.emptyTitle` als `<h2>`, `mosaic.emptyBody`; Inhaberin sieht zusätzlich `home.ownerAction`), leer durch Filter (`mosaic.emptyFilterTitle`, `mosaic.emptyFilterBody`, Button `mosaic.emptyFilterReset`), Fehler (`mosaic.error`, `app.retry`), lädt (Kacheln `--sunken`, Bild blendet in 180 ms ein), Ende.
- Extremfälle: Titel 200 Zeichen oder ein Wort (nur im `aria-label`, nie sichtbar auf Kacheln), Umlaute, Gedanke mit langem Wort (`overflow-wrap: anywhere`), 0, 1, 2 Beiträge (die Zeile füllt bis zur Obergrenze `--mosaic-cap`, der Rest bleibt leer, kein Platzhalter), ein Reel allein (9:16 mit 2 Mal Basishöhe, links bündig), Podcast ohne Folgen-Cover (zeigt das Podcast-Cover).

### 5.2 Feed `/feed` (und `/reels`, `/videos`, Deep-Link `/feed/<id>`)

Chips oben schwebend über dem Bild (dieselben Symbol-Chips und derselbe Tooltip wie in 5.1, Variante `--on-media`: `Alles`, `Reels`, `Videos`; nicht klebend, auf dem Rand der Reel-Folie bzw. über dem Verlauf `--media-scrim-top`). Darunter der Scroll-Container (Details 7). **Jeder Typ hat im Feed genau ein Format**: Reel 9:16 als Vollbild-Folie, Video 16:9 als Karte, Bild 4:3 als Karte, Podcast und Gedanke als Karte.

- `Reels`: nur Folien, ein Reel pro Bildschirm, natives Snap.
- `Videos`: reine Liste aus 16:9-Karten untereinander, **kein Snap** (`data-mode="videos"`: `scroll-snap-type: none`), Titel in voller Breite unter dem Player.
- `Alles` (gemischt, konsistent geprüft): Reels als 9:16-Folien mit Snap, alles andere als Karten im Stapel (mindestens eine Bildschirmhöhe, Beginn rastet ein). Videos erscheinen dort als dieselbe 16:9-Karte wie im Videos-Feed, nie als Vollbild-Folie mit Balken. Es gibt keinen Typ, der im gemischten Feed in einer anderen Form auftritt als im Einzel-Feed.

**Reel-Folie** (9:16), von unten nach oben und rechts:
- Bühne: exakt 9:16, `width: min(100cqw, (100cqh - gap) * 9 / 16)` mit Container-Query-Einheiten der Folie (`container-type: size`), `aspect-ratio: 9 / 16`, mittig; ab 1024 zusätzlich höchstens `--feed-col` und 16 px Abstand oben und unten. Video `object-fit: contain` (Letterbox bei abweichender Quelle, nie `cover`, nie Beschnitt), Rand um die Bühne `--media-bg`. Beispiel Telefon 390 x 788: Bühne 390 x 693, je 47 px Rand; die Chips liegen im oberen Rand.
- Unten links (Abstand 16 px, 44 px über dem Rand wegen Greifzone): Titel `--text-lg` fett, 2 Zeilen, Beschreibung `--text-sm` 88 % weiß, 2 Zeilen, Tags `#tag` als Textlinks (44 px hohe Trefferfläche, kein Badge). Alles auf `--media-scrim-bottom`.
- Rail (`role="group"`, `aria-label` `stream.actionsLabel`), von oben nach unten: **Tempo** (Text "1×", `player.speedButton`), Ton (`reel.mute`/`reel.unmute`), Pause/Abspielen (`reel.pause`/`reel.play`), Teilen (`stream.share`, Symbol `share-3`), Info (`stream.info`). Je 48 px, 8 px Abstand, Hintergrund `--media-btn-bg` (Tempo `--media-chip-bg`, wegen Text). Keine Zähler. Die unteren vier behalten ihre Plätze aus Runde 1; Tempo kommt oben dazu (Fitts, siehe 2). Ab 1024 steht die Rail rechts außerhalb der Karte (wie TikTok Web). Tempo antippen öffnet das Tempo-Sheet (6.15); steht das Tempo nicht auf 1, trägt der Knopf einen 2-px-Ring.
- Mitte: Rückmeldungssymbol (Ton an/aus) 80 px, blendet bei Tippen ein (`opacity` und `scale(0.9 → 1)`, 180 ms) und nach 650 ms aus. Dauerhaft sichtbar nur in den Zuständen: Abspielen (Autoplay aus oder Pause durch Nutzer), Replay (Ende), Fehler.
- Ganz unten: Fortschrittsleiste 3 px (`--progress-h`), Trefferfläche 44 px hoch, `role="slider"`, wächst beim Ziehen oder Fokus auf 6 px (nur `transform`). Füllung per `scaleX`.
- Hinweis `stream.soundHint` ("Zum Hören tippen") als Pille unter den Chips, nur auf der ersten Folie bis zur ersten Ton-Interaktion, 3,5 s sichtbar.
- Zustände je Folie (`data-state`): `idle` (Poster, Abspielsymbol sofern aktiv und Autoplay aus), `playing`, `paused`, `ended` (Replay-Symbol, Beschriftung `stream.replay`, Leiste voll), `error` (`stream.videoError` plus Button `app.retry`, Rail bleibt).

**Videokarte** (16:9, im Stapel):
- Player: `aspect-ratio: 16 / 9`, `object-fit: contain` auf Schwarz (Letterbox bei abweichender Quelle), mobil randlos, ab 768 `--radius-md`; Stapel im Videos-Feed bis 38 rem breit (rechts bleibt Platz für die Pfeile ab 1024). Fortschrittsleiste 3 px am unteren Rand des Players mit 44-px-Greifzone, Abspielsymbol 56 px in der Mitte, solange nichts läuft (idle, paused, ended), Fehler wie bei der Reel-Folie. Autoplay stumm nach 7.14; sind mehrere Karten sichtbar, spielt die mit dem größten Sichtanteil (7.3).
- Direkt unter dem Player die Steuerzeile (`role="group"`, `aria-label` `stream.actionsLabel`), links Pause/Abspielen, Ton, Tempo, rechts Info und Teilen; je 48 px, 8 px Abstand, auf `--media-surface` mit weißem 12-%-Grund. Die Steuerung liegt bewusst unter dem Bild (kein Überdecken, keine Hover-Abhängigkeit, mobil gleich groß wie Desktop).
- Darunter, **über die volle Breite**: Titel `--text-lg` fett ohne Zeilenlimit (bricht um, `overflow-wrap: anywhere`), Meta `Datum · Dauer` (`--text-xs`, tabular), Beschreibung `--text-sm` voll (kein Clamp), Tags als Textlinks (44 px hoch). Reihenfolge im DOM: Player, Steuerzeile, Titel, Meta, Beschreibung, Tags.
- Zustände wie Reel-Folie (`idle`, `playing`, `paused`, `ended`, `error`), Extremfälle: Titel 200 Zeichen oder ein langes Wort (bricht um, kein Abschneiden), keine Beschreibung (Block entfällt), Quelle 4:3 oder hochkant (Letterbox mit seitlichen Balken, Player bleibt 16:9).

**Stapel-Karten** (immer `--media-surface` und weiße Schrift, kein Wechsel zu Hell mitten im Feed):
- Bild-Karte: Bild volle Breite im Verhältnis 4:3 (`--ratio-image`), darunter Titel `--text-lg`, Beschreibung 2 Zeilen, Zeile mit Datum und Teilen (`share-3`). Bild-`alt` = Titel.
- Gedanken-Zeile (Threads-Stil): Avatar 40 px, Name fett, Datum (Link zu `/n/<id>`, 44 px Trefferfläche), Text `--text-base`, darunter Teilen-Icon (`share-3`). Text ist Link zur Einzelseite.
- Podcast-Karte: Cover 1:1, 80 px (Folgen-Cover, sonst Podcast-Cover), Titel, `stream.podcastLabel` plus Dauer, Link `stream.openPodcast` (44 px hoch) zur Podcast-Seite, darunter der volle Podcast-Player (6.9: Position, Stopp, 15 s zurück, Start/Pause, 30 s vor, Tempo). Nie Autoplay, Audio startet nur per Tippen, ein Player zurzeit (andere pausieren).

**Zustände Feed:** lädt (Poster oder `--media-bg`, nach 300 ms `stream.loadingMore` nur beim Nachladen), leer (`stream.emptyTitle`, `stream.emptyBody`), Fehler (`stream.error` plus Retry), Ende (siehe 7.6).

### 5.3 Gedanken `/notes`

Seitenkopf `<h1>` `notes.title`. Für die Inhaberin darunter eine Compose-Zeile (Pille 48 px, Stift-Icon, `composer.placeholder`, öffnet den Editor). Liste Threads-Stil (`<ul aria-label="notes.listLabel">`): Avatar 40, Name, Datum, Text, Teilen. Trenner `--border`, keine Karten. Nachladen wie Mosaik. Zustände: leer (`notes.emptyTitle`, `notes.emptyBody`), Fehler (`notes.error`), Ende (`notes.end`). Nicht-öffentliche Gedanken sieht nur die Inhaberin, mit Hinweis `visibility.unlisted`/`visibility.private` neben dem Datum.

### 5.4 Gedanke `/n/<id>`

Rücklink `notes.backTo` (44 px), Text in `--text-note`, `white-space: pre-line`, Datum (`media.publishedOn` mit langem Datum), Teilen. `<h1>` `notes.pageTitle` (bei Nutzern sichtbar optional, im Prototyp nur Screenreader). Abgeschaltet oder privat ohne Berechtigung: 404-Seite. Keine Links im Text (Klartext, escaped).

### 5.5 Mehr `/more`

Seite, kein Sheet (Tab ist ein Ziel der obersten Ebene). Inhalt: Über (Bio), Sammlungen, Tags (nicht verlinkt im Prototyp, in Produktion zu `/c/<id>` und `/tag/<tag>`), Darstellung (Hell, Dunkel, System und Farbwelt, `theme.*`), Verwaltung (Link, wenn angemeldet) oder `shell.moreLogin`. Ab 1024 stehen Über, Sammlungen, Tags zusätzlich in der rechten Spalte; die Seite bleibt erreichbar (Darstellung, Verwaltung).

### 5.6 Verwaltung `/admin/*` (AdminBar)

Ersetzt die Tab-Leiste in allen `/admin`-Seiten: Medien, Sammlungen, "+" (mittig, 48 px, `--accent`, `--shadow-2`), Teilen, Mehr. Mehr enthält: Einstellungen "Feed und Gedanken" (`prefs.*`: Schalter Gedanken, Schalter Autoplay), Daten, Konto, "Zur Seite", Abmelden (abgesetzt, `--danger`). Ab 1024 wird die AdminBar zur linken Textleiste und "+" zum Button "Neu erstellen" (`adminBar.new`); die rechte Spalte entfällt. Medien: Liste mit Vorschau 48 px, Titel, Typ und Sichtbarkeit als Text mit Trennpunkt (kein Badge). Die bestehenden Admin-Seiten behalten ihre Inhalte (M1 bis M3), nur der Rahmen wird die AdminBar.

"+"-Sheet (`NewSheet`): drei Zeilen je 64 px: Foto oder Video hochladen, Kurzbeitrag schreiben, Podcast-Folge hinzufügen. Ist "Gedanken" aus, bleibt die Zeile sichtbar, `aria-disabled="true"`, Zusatztext `newSheet.noteOff` (Hick: Ausweichweg erklären statt verstecken). Wahl schließt das Sheet und öffnet den jeweiligen Editor, Fokus zurück auf "+" nur beim Abbrechen.

### 5.7 Podcast `/podcast` und `/podcast/<id>`

Unterseite der Startseite (Tab "Start" bleibt aktiv, Rücklink `podcast.backTo`, 44 px). Kein Banner, kein zweites Bild: die Seite besteht aus dem **Podcast-Cover (1:1)** und darunter der **Folgenliste**, jede Folge mit **Folgen-Cover (1:1)**.

- Kopf: Cover `aspect-ratio: 1`, `object-fit: cover`, `--radius-md`, mobil höchstens 18 rem breit und linksbündig, ab 768 14 rem links, daneben unten bündig `<h1>` (Podcast-Name, `--text-2xl`), Beschreibung `--text-sm` gedämpft, Teilen (`share-3`, öffnet das Share-Sheet mit dem Podcast).
- Liste: `<h2>` `podcast.episodesTitle`, `<ul aria-label="podcast.episodesLabel">`, neueste zuerst, Trenner `--border`. Zeile: Folgen-Cover 56 px (1:1, `--radius-sm`), Titel (`<h3>`, `--text-base` fett, bricht um), `Datum · Dauer` (`--text-xs`, tabular), rechts Play-Knopf 48 px (Akzent, `aria-label` `podcast.playEpisode` mit Titel).
- **Cover-Regel**: Hat die Folge kein eigenes Cover, wird immer das Podcast-Cover verwendet, in Liste, Kachel, Feed-Karte, Player und Link-Vorschau. Die Regel gilt serverseitig (siehe 12), der Client bekommt immer eine gültige `coverUrl`.
- Player: Tipp auf Play öffnet unter der Zeile den vollen Player (6.9) und startet die Folge (Audio nur nach Nutzergeste), der Fokus springt auf den Start/Pause-Knopf, der Play-Knopf der Zeile entfällt. Es gibt einen offenen Player zurzeit: Öffnen einer anderen Folge pausiert und schließt die erste. Der Player sieht mobil und auf dem Desktop gleich aus (gleiche Bauteile, volle Spaltenbreite bis 40 rem).
- Deep-Link `/podcast/<id>` (Kachel, Feed-Karte) öffnet die Folge ohne zu starten und scrollt sie in die Mitte.
- Zustände: leer (`podcast.emptyTitle`, `podcast.emptyBody`), Ende der Liste `podcast.end`, Player-Zustände siehe 6.9. Extremfälle: Titel mit 200 Zeichen oder langem Wort, Umlaute, Folge ohne Cover (Fallback sichtbar), Podcast mit einer einzigen Folge.

## 6. Komponenten

Konvention: Props in TypeScript-Notation, `A11y` nennt Rolle, Name, Tastatur. Alle Texte als `copy`-Schlüssel (Präfix je Komponente).

### 6.1 AppShell
Props: `current: "home"|"feed"|"notes"|"more"|"admin"`, `notesEnabled: boolean`, `owner: boolean`, `children`. Rendert Skip-Link, `<nav>`, `<main>`, `<aside>` (ab 1024). Verhalten: Breitenwechsel nur per CSS, kein JS-Breakpoint. Zustände: Verwaltung aktiv wechselt TabBar zu AdminBar. A11y: einmal `<nav>` mit Namen, `<main tabindex="-1">`, nach Routenwechsel Fokus auf `<main>` (Feed: auf den Feed-Container).

### 6.2 TabBar
Props: `items: {key, href, label, icon}[]` (3 oder 4), `current`, `onMedia: boolean` (Feed: dunkle Variante). Zeile: `<a class="nav-item">` mit Icon, Text, `aria-current="page"`. Zustände wie 4. Tastatur: Tab/Umschalt+Tab, Enter. Kein Pfeiltasten-Roving (normale Links). Extremfall: Beschriftung "Gedanken" in 200 % Zoom oder Englisch "Thoughts" (8 Zeichen) bleibt einzeilig, bei Überlauf Ellipse.

### 6.3 FilterChips
Props: `items: {key, icon, label}[]` (höchstens 6, Miller), `value`, `label` (Gruppenname), `onMedia`. Struktur: `<div role="group" aria-label>` mit `<button aria-pressed aria-label="{label}">`, darin Symbol (`aria-hidden`) und `<span>` mit dem Wort, das nur beim aktiven Chip sichtbar ist (der Name kommt immer aus `aria-label`, nicht aus dem sichtbaren Wort, damit er in allen Zuständen gleich bleibt). Tooltip: eine einzige Instanz, `role="tooltip"`, positioniert unter dem Chip, Regeln siehe 5.1. Tastatur: Tab je Chip, Space/Enter, Escape schließt den Tooltip, Pfeile unbelegt (scrollt die Leiste durch den Fokus). Nach Wechsel bleibt der Fokus auf dem Chip, der Tooltip bleibt dabei aus (aktiver Chip zeigt das Wort). Die Leiste scrollt horizontal, aktiver Chip wird bei Fokus sichtbar (`scrollIntoView({inline: "nearest"})`). Zustände: default, hover (nur `(hover: hover) and (pointer: fine)`), focus-visible (Ring plus Tooltip), active (`scale(0.97)`), aktiv (invertiert plus Wort). Disabled gibt es nicht.

### 6.4 Mosaic
Props: `items: {id, type: image|reel|video|podcast|note, title|null, thumbUrl, durationMs|null, text?}[]`, `nextCursor`, `state: loading|ready|error|empty|filteredEmpty`. Das Seitenverhältnis leitet die Komponente aus `type` ab (Reel 9:16, Video 16:9, Bild und Podcast 1:1, Gedanke 1:1 oder 2:1 ab 71 Zeichen), nicht aus den Pixelmaßen der Quelle; `thumbUrl` ist bereits im Zielformat ausgeschnitten (Server-Derivat) oder wird per `object-fit: cover` eingepasst. Render siehe 5.1. Server rendert Seite 1 vollständig (funktioniert ohne JS).

### 6.5 FeedViewport
Props: `items: FeedItem[]` (Reel-Folie oder Karte, chronologisch), `startId?`, `filter: all|reels|videos`, `autoplay: boolean` (Instanz), `nextCursor`. Hält: aktives Element, globalen Ton-Zustand (`muted`, Start `true`), Video-Tempo (`rate`, Start 1) und Podcast-Tempo (`audioRate`, Start 1), Vorlade-Fenster. Modus je Filter: `all` (Folien mit Snap, Stapel dazwischen), `reels` (nur Folien), `videos` (Karten ohne Snap). Verhalten vollständig in 7. A11y: Container `tabindex="-1"` (Fokusziel bei Routeneintritt), Tastaturlistener am Feed-Bereich (nicht am Dokument).

### 6.6 MediaCard (Familie)
Gemeinsame Hülle für ReelSlide, VideoCard, ImageCard, PodcastCard (Karte mit PodcastPlayer), NoteRow: `<article>` (Stapel) bzw. `<section role="group">` (Slide) mit `aria-roledescription` `stream.label` und `aria-label` `stream.slideLabel` (Titel, Typ, Position). Slides tragen kein `role="article"` mit `role="group"` (axe `aria-allowed-role`).

### 6.7 ReelSlide und VideoCard
Gemeinsame Props: `id, title, description|null, tags[], src, poster, durationMs, captions?: {src, lang}[]`. `ReelSlide` (`type: reel`, 9:16-Bühne, Rail rechts, `<section role="group">`) und `VideoCard` (`type: video`, 16:9-Player mit Steuerzeile darunter, `<article>`) teilen sich Zustandsmaschine, Fortschrittsleiste, Ton-, Tempo- und Pause-Logik; Poster und Quelle liegen immer im Zielformat des Typs, weicht die Quelle ab, gilt Letterbox (`object-fit: contain`). Zustände siehe 5.2. Tastatur im fokussierten Element: Enter auf der Tippfläche (nativer `<button>` mit `aria-label`: bei `idle/paused` `stream.tapToPlay`, bei `ended` `stream.replay`, sonst Ton umschalten). Fortschrittsleiste `role="slider"`, `aria-valuemin 0`, `aria-valuemax 100`, `aria-valuenow`, `aria-valuetext` `stream.progressValue` ("0:12 von 0:23"), Pfeil links/rechts je 5 %, Home und Ende. Tempo-Knopf: `aria-label` `player.speedButton` ("Geschwindigkeit ändern, aktuell 1,5×"), sichtbarer Text der Wert. Untertitel: `<track kind="captions">` wenn vorhanden und Button "Untertitel" (CC) in der Rail bzw. Steuerzeile; fehlen sie, steht `stream.noCaptions` im Info-Sheet.

### 6.8 ImageCard
Props: `id, title|null, description|null, src, width, height, date`. Bild `<img alt>` (Titel, sonst `media.untitled`), `loading="lazy"`, `width`/`height` gesetzt (kein CLS). Teilen-Button 44 px.

### 6.9 PodcastPlayer (Folgenseite und Feed-Karte)
Props: `id, title, durationMs, coverUrl` (bereits aufgelöst, siehe Cover-Regel 5.7), `audioUrl`. Ein Bauteil, überall gleich (Folgenseite, Feed-Karte, Telefon, Desktop). Aufbau von oben: **Zeitzeile** `aktuell | Fortschrittsleiste | gesamt` (`--text-xs`, tabular) und darunter die **Steuerzeile** in dieser Reihenfolge: Stopp, 15 s zurück, Start/Pause (groß, 56 px, Akzent bzw. Weiß auf Medienfläche), 30 s vor, Tempo.

- Fortschrittsleiste: natives `<input type="range">` (0 bis 1000), Spur 4 px, Daumen 16 px, Trefferfläche 44 px hoch, `aria-label` `player.seekLabel`, `aria-valuetext` `player.seekValue` ("0:12 von 3:40"), Pfeiltasten und Home/Ende vom Browser. Füllung per Variable `--p` (Hintergrundverlauf, keine Animation).
- **Stopp** = pausieren und auf 0 zurück (`aria-label` `player.stop`); Meldung `player.stopped`; deaktiviert, solange die Position 0 ist und nichts läuft.
- **15 s zurück, 30 s vor** (`player.back`, `player.forward` mit `{seconds}`): zurück ist kurz, damit ein verpasstes Wort ohne Verlust wiederkommt, vor ist länger, damit Abschweifungen und Werbung schnell vorbeigehen. Das ist die Aufteilung der gängigen Podcast-Apps (u. a. Apple Podcasts) und passt zu den Tabler-Symbolen `rewind-backward-15` und `rewind-forward-30`. Feste Werte, nicht einstellbar (Hick); an den Grenzen wird geklemmt (Zurück bei 0 deaktiviert, Vor springt höchstens ans Ende und zeigt dann `ended`).
- **Tempo**: Knopf rechts mit Text ("1×", "1,25×"), Ring 2 px bei Wert ungleich 1; öffnet das Tempo-Sheet (6.15). Das Podcast-Tempo gilt für alle Folgen, ist vom Video-Tempo getrennt und wird nicht gespeichert (Datenschutz, gilt bis zum Neuladen).
- Zustände (`data-state`): `idle` (Start, auch nach Stopp), `loading` (Start gedrückt, Daten noch nicht da: Text `player.loading` in der Meldungszeile, `role="status"`, der Hinweis erscheint im Produkt erst nach 300 ms, der Prototyp zeigt ihn sofort), `playing` (Symbol Pause), `paused`, `ended` (Leiste voll, Symbol Replay `player.replay`, Meldung `player.ended`; "30 s vor" deaktiviert, "15 s zurück", Stopp und die Leiste bleiben bedienbar, kein Autowechsel), `error` (Meldung `player.loadError` in `--danger` bzw. `--on-media-danger` plus Button `app.retry`; Start, Zurück, Vor, Stopp und Leiste deaktiviert, Tempo bleibt bedienbar; Erneut versuchen lädt die Quelle neu). Meldungen stehen in einer `role="status"`-Zeile (höflich, nie `assertive`); sie erscheint nur, wenn es etwas zu sagen gibt.
- Ein Player zurzeit: Startet einer, pausieren alle anderen Audios. Kein Autoplay, nie lautlos starten (Audio). Position wird nicht gespeichert (kein Tracking).
- Disabled-Darstellung: Deckkraft 0,38, `cursor: default`, nativ `disabled`. Alle Knöpfe 48 px (Start/Pause 56), 4 px Abstand in der Reihe, Ziele nie kleiner als 44 px. Auf 375 px belegen die fünf Knöpfe ca. 256 px von 343 px, mit Platz für die Meldungszeile; ab 768 sitzt der Player in der Spalte bis 40 rem, Zeitzeile und Steuerzeile gehen über die volle Spaltenbreite.
- A11y: Gruppe `role="group"` mit `aria-label` `player.groupLabel`; Zeiten sind `aria-hidden` (Position und Gesamtdauer stehen im `aria-valuetext`), Symbolknöpfe tragen `aria-label`, Start/Pause wechselt Namen (`reel.play`, `reel.pause`, `player.replay`). Fokusreihenfolge = optische Reihenfolge.

### 6.10 NoteRow
Props: `id, text, date, visibility, ownerActions?: boolean`. Struktur: Avatar, Zeile Name und `<time>`, Text als Link zu `/n/<id>`, Aktionsleiste (Teilen; für Inhaberin zusätzlich Bearbeiten und Löschen im Menü `notes.moreActions`). Text nur escaped, keine Auto-Links, Zeilenumbrüche erhalten (höchstens 6 Zeilen, serverseitig).

### 6.11 NoteComposerSheet
Props: `mode: create|edit`, `initial?`, `onSubmit`, `max = 200`. Sheet-Inhalt: `<h2>` `composer.title`, Schließen-Button, `<label>` `composer.fieldLabel` plus `<textarea>` (`aria-describedby` Zähler und Fehler, `enterkeyhint`), Meter 3 px (nur `scaleX`), Zähler `composer.counter` ("88 von 200", tabular, am Ende "Noch 20 Zeichen" als Hinweisfarbe `--warning`, über Limit `--danger` und Text `composer.tooLong`), `<fieldset>` `composer.visibilityLegend` mit drei Radio-Chips (`visibility.public`, `visibility.unlisted`, `visibility.private`, Standard Öffentlich), ein Primärbutton `composer.publish` bzw. `composer.save`. Zeichen = Unicode-Codepunkte (`[...text.trim()].length`, serverseitig identisch zu `normalizeNote`: 1 bis 200, nicht UTF-16). Emoji-Folgen zählen je Codepunkt (Familien-Emoji = mehrere). Zustände: default (Button deaktiviert, leer), tippen, nahe am Limit (ab 20), über Limit (Fehler unter dem Feld, Button deaktiviert), sendet (`composer.publishing`, Button aus), Erfolg (Sheet schließt, Toast `composer.published`), Fehler (`composer.error` unter dem Feld, Text bleibt). Ansage per Live-Region nur an den Schwellen 20, 10, 5, 0 und beim Überschreiten (nie bei jedem Zeichen). Schließen mit Inhalt: Rückfrage `composer.discardTitle` mit "Weiterschreiben" (initialer Fokus) und "Verwerfen" (Gefahr), sonst direkt. Escape, Schließen-Button, Scrim-Tipp und Wisch nach unten am Griff lösen dieselbe Prüfung aus.

### 6.12 ShareSheet
Props: `title, url`. Zeigt `shareSheet.linkLabel` (schreibgeschütztes Feld mit URL), Button `shareSheet.copyLink` (Rückmeldung `shareSheet.copied` per `role="status"`, bei Fehler `shareSheet.copyFailed` und Feld markiert), wenn `navigator.share` existiert zusätzlich `shareSheet.systemShare`. Einbettungscode und Podcast-Feed bleiben im bestehenden Teilen-Dialog (m2) der Beitragsseite; dieses Sheet ist die mobile Kurzform im Feed. Der Auslöser ist überall dasselbe Symbol `share-3` (Pfeil) mit `aria-label` `stream.share`: Feed-Rail, Videokarte, Bild-Karte, Gedanken (Zeile und Einzelseite), Profilkopf, Podcast-Seite, AdminBar (dort mit Text). Drei Punkte kommen als Teilen nirgends mehr vor.

### 6.13 AdminBar und NewSheet
AdminBar-Props: `current: media|collections|share|more`. "+" ist ein `<button aria-label="adminBar.new">` (Icon-only braucht Namen), die übrigen vier sind Links mit Text. NewSheet-Props: `notesEnabled`. A11y: Fokus im Sheet startet auf dem Schließen-Button, Rückgabe auf "+" bei Abbruch.

### 6.14 Gemeinsame Sheet-Regeln (Info, Share, Neu, Composer, Verwaltungsmenüs)
Native `<dialog>` mit `showModal()` (Fokusfalle, `inert` ringsum, Escape). Mobil: Boden-Sheet, Breite 100 %, `max-height: 90dvh`, oben `--radius-xl`, Griff 40 x 4 px in einer 44-px-Zone, Scrim `--scrim`. Ab 768: zentrierter Dialog 28 rem, `--radius-lg`, kein Griff. Öffnen: Boden-Sheet `translateY(100% → 0)` in `--dur-sheet` mit `--ease-drawer`, Scrim blendet mit; Dialog: `opacity` und `scale(0.97 → 1)` aus dem Zentrum (Modals bleiben zentriert). Schließen `--dur-base`, schneller als Öffnen. Wisch nach unten am Griff: Schwelle 96 px oder Geschwindigkeit über 0,5 px/ms, dazwischen springt es zurück; Tippen auf den Scrim schließt. Sichtbarer Schließen-Button immer vorhanden (Geste nur Zusatz). Fokus nach Schließen zurück auf den Auslöser. Hintergrund bleibt scroll-gesperrt, im Feed pausiert das aktive Video nicht (Sheet ist modal, Ton bleibt wie gewählt; Info-Sheet darf es nicht stören).

### 6.15 SpeedControl (Tempo, ein Muster für Video, Reel und Podcast)

Props: `scope: "video" | "audio"`, `value` (eine von 0,5 / 0,75 / 1 / 1,25 / 1,5 / 1,75 / 2), `onChange`. Zwei Teile: der **Auslöser** (Knopf mit dem Wert als Text, Orte siehe 5.2 und 6.9) und das **Tempo-Sheet** (gemeinsame Sheet-Regeln 6.14): `<h2>` `player.speedTitle`, Schließen-Button, `<fieldset>` mit sieben Radio-Chips (`player.speedValue`, die 1 trägt den Zusatz `player.speedNormal`), die gewählte Stufe invertiert (wie Chips und Segmente). Der Fokus startet auf der aktuellen Stufe.

- Wirkung sofort beim Wählen (`input.playbackRate`), also hörbar und sichtbar, während das Sheet offen ist; kein Bestätigen. Mausklick oder Tipp auf eine Stufe schließt das Sheet nach 180 ms; Pfeiltasten wechseln die Stufe nur, ohne zu schließen (Escape oder Schließen beendet). Ansage per Live-Region `player.speedChanged` ("Geschwindigkeit 1,5×").
- Tonhöhe bleibt erhalten (`preservesPitch`, Standard der Browser). Bereich 0,5 bis 2,0 ist von allen Zielbrowsern ohne Weiteres unterstützt.
- Zwei getrennte Werte: Video und Reel teilen eines, der Podcast hat ein eigenes. Grund: ein Hörer, der Podcasts mit 1,5× hört, will Reels nicht mit 1,5× sehen. Beide gelten bis zum Neuladen und werden nicht gespeichert.
- Platz im Feed (Entscheidung): **Reel**: fünfter Knopf oben in der Rail (Tabelle in 2: Fitts, Hick); **Videokarte**: dritter Knopf der Steuerzeile unter dem Player (Pause, Ton, Tempo); **Podcast-Player**: letzter Knopf der Steuerzeile. Gleiches Aussehen (Text, Ring bei ungleich 1), gleiches Sheet.
- Kürzel nur mit Fokus im Feed-Bereich (WCAG 2.1.4): `>` eine Stufe schneller, `<` eine Stufe langsamer; an den Enden bleibt der Wert und die Ansage wiederholt ihn. Auf Eingabefeld und Schieberegler gilt das Kürzel nicht. Im Podcast-Player gibt es kein eigenes Kürzel (der Player ist normale Seite, nicht Feed).
- Prototyp: die 0,2-fache Wiedergabe der kurzen Demo-Clips wird mit dem Tempo multipliziert (`SLOW x Wert`); die Anzeige zeigt den echten Wert.

## 7. Feed-Verhalten (verbindlich)

1. **Snap**: Container `#feed { overflow-y: auto; scroll-snap-type: y mandatory; overscroll-behavior: contain }`, Slides `height: 100%; scroll-snap-align: start; scroll-snap-stop: always`. Im Modus Videos (`data-mode="videos"`) entfällt das Snap vollständig (`scroll-snap-type: none`), die Liste scrollt frei. Das ist die Lehre aus dem alten Prototyp: keine JavaScript-Schrittnavigation, kein `wheel`- oder `touchmove`-Abfangen, kein `preventDefault` auf Scroll. Wischen und Mausrad sind nativ.
2. **Stapel**: `section.stack { scroll-snap-align: start; min-height: 100% }`. Im Stapel liegen Videokarten, Bilder, Podcasts und Gedanken. Ist ein Stapel höher als der Container, scrollt der Besucher darin frei (natives Snap-Verhalten für Bereiche größer als der Snapport), danach rastet der nächste Reel ein. Karten tragen `scroll-margin-top`, damit Tastatur- und Pfeilsprünge nicht unter den Chips landen. Muss auf Safari (iOS) mit echtem Gerät geprüft werden (offener Punkt).
3. **Aktives Element**: `IntersectionObserver` mit `root` = Container und `threshold: [0, 0.25, 0.5, 0.75, 1]`, beobachtet werden Reel-Folien und Videokarten. Aktiv wird das Element mit dem größten Sichtanteil, sofern dieser mindestens 0,5 beträgt; bei Gleichstand das erste im Dokument. Fällt der aktive unter 0,5 oder verliert gegen ein größeres, wird er sofort inaktiv (pausiert). Bilder, Podcasts und Gedanken zählen nie als aktiv (kein Autoplay). Höchstens ein Video spielt.
4. **Wiedergabe**: aktiv + Autoplay erlaubt: `muted = Ton-Zustand`, `play()`; Ablehnung durch den Browser (`play()` rejected) führt nach `idle` mit Abspielsymbol. Inaktiv: `pause()`. Beim Wiederbetreten: bei `ended` von vorn, sonst weiter.
5. **Ton-Zustand**: global (eine Variable), startet `muted = true`. Tippen auf die Bühne schaltet um, setzt `muted` an allen Videos und zeigt 650 ms das Mittel-Symbol; Rail-Button und Taste M tun dasselbe. Der Zustand bleibt für alle Folien und Karten, bis die Seite neu geladen wird (kein Speichern, Datenschutz). Ansage per `aria-live="polite"` (`stream.soundOn`/`stream.soundOff`). Safari kann unmutiertes Autoplay auf einem anderen Element ablehnen: dann `idle`, Antippen startet.
6. **Fortschritt**: 3-px-Leiste, aktualisiert per `requestAnimationFrame` nur beim Spielen des aktiven Videos (`transform: scaleX`), keine `timeupdate`-Ruckler. Ziehen und Tippen auf die 44-px-Zone suchen (`pointerdown/move`, `setPointerCapture`), Tastatur siehe 6.7. `aria-valuenow` aus `timeupdate` (selten genug).
7. **Ende**: kein `loop`. `ended` → Zustand `ended`: Leiste voll, Mittel-Symbol Replay, Tippen oder Taste Space startet von vorn. Kein Autowechsel.
8. **Vorladen**: aktives Element `preload="auto"`, Nachbarn (Index ± 1) `preload="metadata"` mit gesetztem `src`, alle anderen `preload="none"` ohne `src`. Datensparmodus: Nachbarn nur `metadata` des Posters, kein Videovorladen. Beim Verlassen eines Slides mit Abstand größer als 2 wird `src` entfernt (`removeAttribute('src')`, `load()`) um Speicher zu sparen.
9. **Poster**: jeder Slide hat ein Poster (serverseitig erzeugtes Standbild, `poster` und als `--media-bg`-Platzhalter bis zur Dekodierung). Im Prototyp zeigt `#t=0.1` das erste Bild (Ersatz). Fehlendes Poster ist ein Fehler im Datenmodell, nicht ein Shimmer-Fall.
10. **Tastatur** (nur wenn der Fokus im Feed-Bereich liegt; WCAG 2.1.4, Kürzel wirken nicht global): Pfeil unten, Bild-ab, J = nächster (Schritt = nächste Folie oder nächste Karte, also auch innerhalb eines Stapels Karte für Karte); Pfeil oben, Bild-auf, K = vorheriger; Leertaste = Abspielen/Pause (nicht auf Buttons und Links, dort bleibt Aktivieren); M = Ton; I = Info-Sheet; `>` und `<` = Tempo eine Stufe schneller bzw. langsamer (6.15); Home/Ende = erster/letzter. Tastaturwechsel springt sofort (`behavior: auto`), Pfeil-Buttons am Desktop scrollen weich (`smooth`, bei reduzierter Bewegung sofort). Bei Fokus auf Eingabefeld oder Schieberegler wirken Pfeile am Feld.
11. **Endzustand ohne Wraparound**: letzter Eintrag ist `FeedEnd` (volle Höhe): `stream.endTitle`, `stream.endBody`, Buttons `stream.endTop` (scrollt nach oben, per Tastatur sofort) und `stream.endHome`. Keine Endlosschleife, Pfeil nach unten am Ende tut nichts.
12. **Deep-Link**: beim Aktivieren `history.replaceState(null, "", "/feed/<id>")` (kein neuer Verlauf je Slide, Zurück verlässt den Feed). Direktaufruf `/feed/<id>` und Kachel-Link positionieren den Container auf den Beitrag (`scrollTop`, sofort, kein Smooth). Ist der Beitrag nicht im aktuellen Filter, wechselt der Filter auf `Alles`. Zurück aus dem Feed zum Tab zeigt die letzte Position (`/feed/<letzteId>`).
13. **Nachladen**: Cursor wie Mosaik, ab zwei Slides vor dem Ende (Sentinel). Zustand `stream.loadingMore`, Fehler mit Retry unterhalb des letzten Slides, Ende wenn `nextCursor === null`.
14. **Autoplay-Regeln** (Reihenfolge, die erste zutreffende gewinnt): (a) `prefers-reduced-motion: reduce` → kein Autoplay; (b) Datensparmodus (`navigator.connection?.saveData` oder `Save-Data`-Header) → kein Autoplay; (c) Instanz-Schalter `autoplay = false` → kein Autoplay; sonst stumm automatisch. Ohne Autoplay: Poster, Abspielsymbol, Hinweis `stream.noAutoplay` einmalig (nicht beim Reduced-Motion-Nutzer wiederholen), Tippen startet stumm (global Ton-Zustand bleibt).
15. **Sichtbarkeit**: Tab im Hintergrund (`visibilitychange`) pausiert, Rückkehr setzt nur bei erlaubtem Autoplay fort.
16. **Kein Tracking**: keine Beacons, keine Wiedergabezähler im Feed (die bestehende anonyme Statistik aus M3 bleibt unabhängig davon und wird hier nicht ausgelöst).
17. **Tempo**: zwei globale Werte (Video und Reel gemeinsam, Podcast getrennt), Start 1, Stufen 0,5 / 0,75 / 1 / 1,25 / 1,5 / 1,75 / 2. Bei Wechsel auf eine neue Folie oder Karte gilt der Wert sofort (`playbackRate` wird beim Start gesetzt). Nicht gespeichert (kein Cookie, kein Storage, bis zum Neuladen). Bedienung und Texte siehe 6.15.

## 8. Barrierefreiheit

- Kontrast und Ziele siehe 3.2 und 4. Fokusring überall sichtbar, auf Medienfläche doppelt (3.3). Kein `outline: none` ohne Ersatz.
- Seitenstruktur: je Ansicht genau ein `<h1>` (im Feed visuell versteckt, `stream.label`), danach `<h2>` je Beitrag; Landmarken `nav`, `main`, `aside`.
- Videosteuerung per Tastatur vollständig (Tippfläche als nativer Button, Rail-Buttons, Slider). Jede Icon-only-Schaltfläche hat `aria-label`. Die Pause-Schaltfläche erfüllt WCAG 2.2.2 (Pause, Stopp, Ausblenden für bewegte Inhalte über 5 s).
- Chips ohne Wort: `aria-label` immer gesetzt (Name = Wort), `aria-pressed` für den Zustand; der Tooltip ist eine Zusatzhilfe, kein Namensträger und wird deshalb nicht per `aria-describedby` doppelt vorgelesen. Tooltip nach WCAG 1.4.13: schließbar (Escape), überfahrbar, bleibt bis Verlassen. Auf Touch ersetzt der aktive Chip mit Wort den Hover.
- Symbolknöpfe im Player (Stopp, 15 zurück, 30 vor, Tempo, Teilen, Info) tragen immer `aria-label` mit der Handlung; Tempo nennt den aktuellen Wert. Zeitangaben stehen im `aria-valuetext` des Reglers, nicht doppelt in der Leseordnung.
- Ansagen: `aria-live="polite"` bei Slidewechsel (`stream.announce`), Ton (`stream.soundOn/Off`), Tempo (`player.speedChanged`), Player-Zustände (lädt, Fehler, Ende, Stopp), Nachladen, Zeichenzähler-Schwellen, Teilen-Ergebnis, Toast. Nie `assertive`, außer Fehlerblock beim Laden mit Fokus.
- Fokusführung: nach Routenwechsel Fokus auf `<main>` (Feed: auf den Container); Sheets: Fokus hinein, danach zurück zum Auslöser. Fokus bleibt nach Chipwechsel auf dem Chip.
- Untertitel: `<track kind="captions">` wird unterstützt, sobald das Datenmodell sie liefert (Folgeaufgabe). Bis dahin zeigt das Info-Sheet `stream.noCaptions`. Videos ohne Sprache brauchen keinen Hinweis; Hinweis ist Pflicht, sobald Sprache vorkommt (Redaktion).
- Bewegung: siehe 3.6, `prefers-reduced-motion` und Datensparmodus ohne Autoplay.
- Farbe allein trägt nie Bedeutung: aktiver Tab hat Fettdruck plus Pille, aktiver Chip wechselt Helligkeit und `aria-pressed`, Fehler haben Text.
- Zoom bis 200 %: Layout bleibt einspaltig bis zum Tab-Leistenüberlauf, nichts schneidet Text ab (Titel umbrechen, Beschreibung ist per Info lesbar). Textabstand-Überschreibung (WCAG 1.4.12) bricht nichts, weil Höhen nicht fix an Text gebunden sind.
- Orientierung: Querformat auf dem Handy: Feed-Karte 9:16 zentriert, Rail seitlich; keine Sperre.
- Kein `autofocus` außer im Composer (Textfeld) nach Öffnung.

## 9. Responsive Verhalten

| Bereich | 375 (Telefon) | 768 (Tablet) | 1280 (Desktop) |
|---|---|---|---|
| Navigation | Tab-Leiste unten (3 oder 4) | Icon-Leiste links 72 px | Icon- und Textleiste links 232 px |
| Start | Profilkopf, Symbol-Chips (aktiv mit Wort), Mosaik in Justified-Zeilen randlos, Fuge 2 px, Basishöhe 7 rem | Gutter 32, Fuge 6 px, Radius 14, Basishöhe 9,5 rem, max. 56 rem | wie Tablet in der mittleren Spalte, rechts Über/Sammlungen/Tags |
| Feed | Reel: 9:16-Bühne so groß wie passt (Beispiel 390 x 693 in 390 x 788), Rail im Bild; Videos: 16:9-Karten randlos, Titel in voller Breite; Podcast-Karte mit vollem Player | Reel: Bühne 9:16 mittig, Rail im Bild; Videos: Karten bis 38 rem mit Radius | Reel: Bühne 9:16 (max. 30 rem) mit 16 px Abstand, Rail neben der Bühne, Pfeile rechts in der Spalte; Videos: Karten bis 38 rem |
| Gedanken | Liste volle Breite, Gutter 16 | Spalte max. 40 rem mittig | Spalte max. 40 rem in der Mitte |
| Podcast-Seite | Cover höchstens 18 rem, Folgenliste volle Breite, Player volle Breite | Cover 14 rem links neben Titel, Liste bis 40 rem | wie Tablet in der mittleren Spalte |
| Sheets | Boden-Sheet | Zentrierter Dialog 28 rem | Zentrierter Dialog 28 rem |
| AdminBar | Untere Leiste mit "+" mittig | Icon-Leiste links, "+" in der Reihe | Textleiste links, Button "Neu erstellen" |

Kein horizontales Scrollen außer den Chips. Hochformat und Querformat: Feed-Container nutzt `dvh`, Safe-Area links und rechts im Querformat.

## 10. Alt zu neu (ersetzte Regeln)

| Quelle | Alt | Neu (M4) |
|---|---|---|
| m1-spec 1.1, Z. 32 | Raster: Titel unter dem Bild, kein Overlay, keine Typ-Icons, Karten gleichmäßig | Mosaik ohne Titel unter der Kachel; Dauer-Pille und Textkachel sind Teil der Kachel; Titel im Feed und `aria-label`; Kacheln in festen Formaten (Reel 9:16, Video 16:9, Bild und Podcast 1:1, Gedanke 1:1 oder 2:1) |
| M4 Runde 1, 5.1 und 5.2 | Chips mit Wort, Mosaik als 3-Spalten-Grid mit Spans (Reel 1x2, Video 2x1), `dense`; Video im Feed als Vollbild-Folie (`contain`); Podcast-Karte mit 72-px-Cover und einem Abspielknopf; Rail mit 4 Knöpfen; Teilen als drei verbundene Kreise | Symbol-Chips mit Tooltip (aktiv mit Wort); Justified-Mosaik mit festen Formaten (Reel 9:16, Video 16:9, Bild und Podcast 1:1); Video als 16:9-Karte, Reel als 9:16-Folie mit Letterbox; Podcast-Seite mit Cover, Folgenliste und vollem Player; Rail mit Tempo als fünftem Knopf; Teilen als Pfeil `share-3` |
| m1-spec 0, Z. 9 | "kein Overlay, Badges, Autoplay-Vorschau" | Overlay nur im Feed (Verlauf mit Text, Rail); Autoplay stumm im Bild; weiterhin keine Badges, keine Zähler |
| m1-spec 1.1, Z. 65 | "Mehr laden" Button | Cursor-Nachladen per Sentinel; Link `mosaic.loadMore` nur als Fallback ohne JS |
| m1-spec 1.2 und m2-spec Z. 145 | Typ-Navigation Bilder, Reels, Videos, Podcasts als Textlinks in der Kopfzeile mit Unterstreichung; Sprungnavigation einzeilig | Tab-Leiste (Start, Feed, Gedanken, Mehr) plus Filter-Chips; Typ-Routen `/images`, `/reels`, `/videos`, `/podcasts` bleiben als Direktlinks erreichbar (SEO), sind aber nicht mehr in der Hauptnavigation |
| m1-spec 1.4 (ReelViewer) | `<dialog>`-Vollbild, nur Buttons, keine Wischgesten, kein Scroll-Snap, kein Autoplay, Crossfade ohne Verschiebung, Tasten nur im Dialog | Entfällt vollständig. Ersatz: FeedViewport mit nativem Scroll-Snap (Wischen und Mausrad), Autoplay stumm, Ton per Tippen, Tasten im Feed-Bereich, kein Dialog |
| m1-spec 3.2, Z. 221 | Startseite: eine Zeile je Typ, Abschnitte mit "Alle ansehen" | Ein Mosaik, alles gemischt, Filter-Chips; keine Abschnitte je Typ |
| m1-spec 3.3 | Beitragsseite `/p/<id>` mit Player, kein Teilen (M2) | Beitragsseite bleibt (SEO, Link-Vorschau, Direktlink), Teilen kommt aus m2; Verlinkung aus dem Feed ist `/feed/<id>` |
| design-spec Z. 9 | Redaktionell und still, warmes Papier, Serifen-Überschriften, keine Gradienten, keine Zähler, keine Skeleton-Shimmer, kein Autoplay | Kühles Off-White, Sans-Überschriften, Verlauf nur als Lesbarkeits-Scrim im Feed, weiterhin keine Zähler, Poster statt Shimmer, Autoplay stumm erlaubt |
| design-spec Z. 9 | "Schatten nur für die Formularkarte und das mobile Menü" | Schatten zusätzlich für "+"-Button und Sheets; sonst keine |
| design-spec (Überschriften) | `--font-serif` für h1 bis h3 | alle Sans, `--font-serif` nicht mehr genutzt |
| m3-spec 6 (Skins), tokens.css | Standard "Papier", Warm Terrakotta auf Sand, Kontrast Schwarz Weiß mit kräftigem Blau | Standard kühles Off-White mit Petrol (3.1); Warm Terrakotta auf warmem Grau; Kontrast mit dunklem Petrol statt Blau (3.4). Alle drei in Hell und Dunkel, 30 Paare bestanden |
| m3-spec 3.3 (ThemePicker) | Texte `theme.standardHelp` "Ruhiges Petrol auf Papier" | Text bleibt gültig, optional neu: "Ruhiges Petrol auf kühlem Off-White" (nur Texte, kein Muss) |
| m2/m1 `--radius-*` | 6 / 10 / 16 | 10 / 14 / 20 / 28 (3.6) |
| m1 Motion | Dialog öffnen als Opacity, keine Verschiebung | Sheets dürfen `translateY` (Boden-Sheet), sonst nur Opacity und Scale; weiterhin nur transform und opacity |
| m1/m2 Navigation | Seitenkopf mit Wortmarke und Umschaltern (Theme, Sprache) | Wortmarke steht im Profilkopf und in der Desktop-Leiste; Theme und Farbwelt unter "Mehr"; Sprache unverändert über die Fußzeile (offen, 14) |
| M1 Tastaturregel | "Tasten wirken nur im geöffneten Dialog, keine globalen Kürzel" | Kürzel wirken nur im Feed-Bereich, nicht global (WCAG 2.1.4); Prinzip bleibt |

## 11. Neue Texte

Bestehende Schlüssel bleiben unverändert (Wiederverwendung: `reel.mute`, `reel.unmute`, `reel.play`, `reel.pause`, `media.type*`, `media.publishedOn`, `media.untitled`, `visibility.*`, `app.theme*`, `app.retry`, `theme.*`, `home.footerNote`, `share.pageIntro`, `player.durationLabel`). Neue Gruppen in `copy.de.json` und `copy.en.json` (gleiche Schlüssel und Platzhalter): `shell` (Navigation, Mehr, Spalte), `mosaic` (Chips, Kachel-Labels, Zustände), `stream` (Feed: Chips, Rail, Zustände, Tastaturhinweis; Name `stream`, weil `feed` bereits den RSS-Bereich belegt), `notes`, `composer`, `adminBar`, `newSheet`, `shareSheet`, `prefs` (Instanz-Schalter). Insgesamt 150 neue Schlüssel je Sprache aus Runde 1.

Runde 2 (2026-11-25), gleiche Struktur, `de` und `en` Schlüssel für Schlüssel und Platzhalter für Platzhalter synchron (981 Schlüssel je Datei, geprüft):

| Gruppe | Neu | Geändert |
|---|---|---|
| `player` (17 minus 1) | `groupLabel`, `stop`, `back` ({seconds}), `forward` ({seconds}), `replay`, `seekLabel`, `seekValue`, `loading`, `loadError`, `ended`, `stopped`, `speedTitle`, `speedButton` ({rate}), `speedValue`, `speedNormal`, `speedChanged` | |
| `podcast` (neue Gruppe) | `backTo`, `episodesTitle`, `episodesLabel`, `episodeLabel`, `playEpisode`, `coverAlt`, `episodeCoverAlt`, `emptyTitle`, `emptyBody`, `end` | |
| `stream` | `openPodcast` | `keysHint` (nennt jetzt `<` und `>`) |

Chip-Tooltips und Chip-`aria-label` brauchen keine neuen Schlüssel: Sie nutzen die vorhandenen Chip-Wörter (`mosaic.chipAll` bis `mosaic.chipNotes`, `stream.chipAll` bis `stream.chipVideos`). `aria-label` und Tooltip-Text sind absichtlich identisch (ein Text, ein Ort). Teilen heißt weiter `stream.share` ("Teilen") und `shareSheet.title`; nur das Symbol ändert sich. Tempo-Werte werden mit `player.speedValue` und dem Zahlenformat der Sprache gebildet (de "1,25×", en "1.25×").

## 12. Umsetzungshinweise für die Programmierer

1. `m4-tokens.css` nach `apps/web/src/styles/tokens.css` übernehmen (Reihenfolge der Blöcke beibehalten), `tokens-contrast.test.ts` läuft unverändert (Referenzwert 16,2 bleibt gültig, gerechnet 16,16). `tokens.css` unter `docs/design/` bleibt als Archiv, ersetzt durch diese Datei nach Freigabe.
2. Heading-Schrift in `Base.astro` und Komponenten auf `--font-sans` stellen; `--font-serif` nicht mehr referenzieren.
3. Routen: `/feed`, `/feed/<id>`, `/notes`, `/n/<id>`, `/more`; `/reels` und `/videos` zeigen den Feed mit Filter. Meta `viewport-fit=cover`.
4. Instanzdaten (API): `notesEnabled`, `autoplay` (Standard an). Beide in `GET /api/public/site`.
5. Bilder: `width`, `height`, `loading="lazy"`, `decoding="async"`; Poster als eigenes Derivat je Video, **im Format des Typs** (Reel 9:16, Video 16:9), Kachel-Derivate ebenfalls strikt in diesem Format.
6. Formate (Regel für alle Ausgabeorte): Video 16:9, Reel 9:16, Podcast- und Folgen-Cover 1:1, Bild unverändert 1:1 in der Kachel und 4:3 im Feed. Quellen mit abweichendem Format werden im Player und im Vollbild nie beschnitten (`object-fit: contain`, Letterbox). Kachel und Poster sind strikt im Zielformat und werden serverseitig erzeugt; ob bei abweichender Quelle als Mittelausschnitt oder als Letterbox-Poster, ist offen (siehe 14.2). Der Upload prüft das Format nicht, er warnt nur (`Tesler`: das System trägt die Anpassung).
7. **Podcast-Datenmodell** (Auswirkung der Cover-Regel): `podcast.coverUrl` ist Pflicht (1:1, Upload mit Zuschnitt auf Quadrat, empfohlen mindestens 1000 x 1000). `episode.coverUrl` ist optional (`null`). Die API liefert in allen Antworten (Liste, Feed, Mosaik, Einzelfolge, RSS-`itunes:image`, Link-Vorschau) das aufgelöste Cover `coverUrl = episode.coverUrl ?? podcast.coverUrl`, damit kein Client die Regel nachbauen muss; zusätzlich `coverIsFallback: boolean`, falls die Verwaltung "Eigenes Cover hinzufügen" anbieten will. Entfernt die Inhaberin ein Folgen-Cover, greift der Fallback sofort. Der bisherige Banner/Hero-Upload entfällt aus Podcast-Einstellungen und Seite (Daten bleiben in der Datenbank, werden nicht mehr angezeigt).
8. Routen: zusätzlich `/podcast` und `/podcast/<id>` (Podcast-Seite). `/podcasts` (Typ-Route) leitet dorthin; Folgen-Einzelseiten `/p/<id>` bleiben für SEO und Link-Vorschau bestehen.
9. Tempo und Position werden nie gespeichert (kein Storage, keine Anfrage), siehe 7.17 und 6.15.
10. Prototyp-Eigenheiten, die nicht ins Produkt gehören: Wiedergabe der Reels und Videos mit 0,2-facher Geschwindigkeit mal Tempo (Clips unter 1 s), erstes Bild per `#t=0.1` (Videokarten laden es sofort), Demo-Folgen sind 3 bis 4 s lang (die Sprünge um 15 und 30 s klemmen deshalb an den Grenzen, die Dauer in Liste und Player ist die echte der Clips), Schalter in "Mehr" (Inhaberin, reduzierte Bewegung, Datensparmodus, Podcast: langsames Netz, Podcast: Ladefehler), Tags und Sammlungen ohne Ziel.

## 13. Prototyp

`docs/design/prototype/index.html` (Rahmen mit Geräte-Umschalter Telefon 390, Tablet 820, Desktop) lädt `app.html`. Beide laufen ohne Server (`file://`, Doppelklick auf `index.html`) oder mit `python3 -m http.server` im Repo-Wurzelordner (dann `http://localhost:8000/docs/design/prototype/`). Medien kommen relativ aus `../../../demo/media/` (gesetzt, nicht kopiert). Bedienung: Tab "Mehr" für Hell/Dunkel, Farbwelt, Gedanken ein/aus, Autoplay, Inhaberin, Simulationen (reduzierte Bewegung, Datensparmodus, Podcast langsames Netz, Podcast Ladefehler). Auf der Startseite: Chips nur mit Symbol (Maus darüberfahren oder per Tab fokussieren zeigt den Tooltip, antippen zeigt das Wort am aktiven Chip). Im Feed: Tippen = Ton, Pfeile, Leertaste, M, I, `<` und `>` für das Tempo; Tempo-Knopf "1×" öffnet das Tempo-Sheet. Podcast: Kachel "Podcasts" auf der Startseite oder Link `#/podcast`; Play an einer Folge öffnet den vollen Player. Auf einem Telefon im selben Netz `http://<LAN-IP>:8000/docs/design/prototype/app.html` (Server im Repo-Wurzelordner, damit `demo/media` erreichbar ist).

## 14. Offene Punkte (nicht blockierend, Annahme gilt)

1. "Alles" im Feed rendert Reels als 9:16-Folien und alles andere (Videos als 16:9-Karte, Bilder, Podcasts, Gedanken) als Karten im Stapel (Annahme). Alternative: alles als vollflächige Seiten, ein Beitrag pro Bildschirm; verworfen, weil Videos dann entweder beschnitten oder mit Balken im Hochformat erscheinen würden (widerspricht Format-Regel). Empfehlung: Annahme beibehalten.
2. Mosaik: erledigt (Justified-Zeilen, kein `dense`, Tab-Reihenfolge = Optik). Offen bleibt nur, ob Reel- und Video-Kacheln mit abweichender Quelle als Mittelausschnitt (Annahme, im Prototyp) oder als Letterbox-Poster erzeugt werden (Redaktionsfrage, siehe 12.6).
3. Sprachumschalter: bleibt wie in M0 bis M3 in der Fußzeile bzw. in "Mehr" (Annahme).
4. Untertitel: Datenmodell hat noch keine Spuren; Folgeaufgabe.
5. Safari-iOS: Snap mit hohem Stapel und Autoplay auf echtem Gerät prüfen.
6. Prüfstand `tokens-contrast.test.ts` gegen `m4-tokens.css` lief grün (183 Tests); der Programmierer läuft ihn nach der Übernahme erneut.

7. Tempo-Wert je Typ: Video/Reel und Podcast getrennt (Annahme, 6.15). Alternative: ein gemeinsamer Wert. Empfehlung: getrennt.
8. Tab "Mehr" mit `menu-2` statt drei Punkten (Annahme aus Wunsch 5). Wenn Samuel die Punkte dort mit Beschriftung weiter möchte, ist es eine Zeile im Sprite.
9. Podcast-Player-Fehler und Ladezustand sind nur über die Prototyp-Schalter in "Mehr" erreichbar (Tippen in einem echten Netz ist zu schnell).
10. Ungeprüft: Tooltip bei echter Maus auf einem Gerät mit Touch und Maus gleichzeitig (Hybrid), Safari-Verhalten von `container-type: size` mit `scroll-snap`, VoiceOver und TalkBack (nur Struktur und Namen geprüft, nicht angehört).
