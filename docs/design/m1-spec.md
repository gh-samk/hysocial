> **Ersetzt durch [m4-spec.md](m4-spec.md) (Stand 2026-11-25) und danach durch [m5-spec.md](m5-spec.md) (Stand 2026-11-26).** Die Verbote Overlay, Wischgesten und Scroll-Snap entfallen. Diese Datei bleibt nur als Verlauf stehen.

# HySocial M1: Design-Spezifikation

Gilt zusätzlich zu `design-spec.md` (M0). Alles dort Gesagte (Richtung, Bausteine, Zustände, Motion, Barrierefreiheit) bleibt bindend. Hier steht nur, was M1 neu braucht. Tokens: `tokens.css`. Texte: Schlüssel `media.*`, `upload.*`, `visibility.*`, `grid.*`, `player.*`, `reel.*`, `seo.*` in `copy.de.json` / `copy.en.json` (196 neue Schlüssel, identische Platzhalter). Der Programmierer kopiert die Dateien nach `packages/i18n`.

## 0. Abweichungen und Token-Ergänzung

| Punkt | Entscheidung | Begründung |
|---|---|---|
| Skill `ui-ux-pro-max` empfiehlt für Medien-Galerien Masonry, Hover-Zoom, Overlays mit Badges, Autoplay-Vorschau | Verworfen: gleichmäßiges Raster, kein Zoom, kein Overlay, Titel unter dem Bild, nie Autoplay | Projektvorgabe "ruhig, kein Druck"; Plan Schritt 8 verbietet Zähler/Badges. |
| Skill empfiehlt Skeleton-Shimmer | Verworfen: Text `*.loading` nach 300 ms, Platzhalterflächen statisch in `--sunken` | M0-Regel "keine Skeleton-Shimmer". |
| Eigene Player-Oberfläche | Verworfen: native `<video controls>` / `<audio controls>` | Tastatur, Screenreader, Vollbild, AirPlay gratis und geprüft. Weniger Code, weniger Fehler. |
| Neue Tokens | Nur vier Seitenverhältnisse (unten). Keine neuen Farben, Abstände oder Radien. | Seitenverhältnisse sind Daten, keine Magic Numbers; sie gehören in `tokens.css` (Programmierer ergänzt in beiden Kopien, `docs/design/tokens.css` und `apps/web/src/styles/tokens.css`). |

```css
/* Ergänzung in :root von tokens.css */
--ratio-image: 4 / 3;
--ratio-reel: 9 / 16;
--ratio-video: 16 / 9;
--ratio-podcast: 1 / 1;
```

Weitere Leitwerte aus Bestand: Seitenbreite `--container-wide`, Textbreite `--container-text`, Reel-Player-Breite `--container-narrow`, Abstände `--space-*`, Tippfläche `--tap`, Zustandsfarben `--success|warning|danger(-bg)`, Radien `--radius-*`, Motion `--dur-*` mit `--ease-out`, Ebenen `--z-overlay`.

## 1. Komponenten

Bestehende Klassen wiederverwenden: `.btn`, `.btn-primary`, `.btn-secondary`, `.link-btn`, `.text-link`, `.notice(-danger|-success|-warning)`, `.field`, `.field-error`, `.help`, `.radio-card`, `.icon-btn`, `.spinner`, `.scrim`, `.visually-hidden`. Neue Klassen nur für: `.media-grid`, `.media-card`, `.type-nav`, `.chip`, `.dropzone`, `.upload-item`, `.media-table`, `.dialog`, `.viewer`.

### 1.1 MediaGrid

Props: `items: {publicId, type, title|null, thumbUrl|null, width, height, durationMs|null}[]`, `type: image|reel|video|podcast`, `nextCursor: string|null`, `section: string` (für `grid.listLabel`), `columns` (nur CSS). Server rendert Seite 1 vollständig (funktioniert ohne JS); "Mehr laden" ist ein echter Link `?cursor=` (Fallback) und wird mit JS zu einem Button, der nachlädt und anhängt.

Struktur: `<ul class="media-grid" aria-label="…">`, je `<li><a href="/p/<id>">` mit `<figure>`: Bild (`<img loading="lazy" decoding="async" width height alt>`), darunter `<figcaption>`: Titel (`--text-base`, `--weight-medium`, Umbruch erlaubt, max. 3 Zeilen per `line-clamp`, voller Titel auf der Beitragsseite) und bei Video/Reel/Podcast eine Metazeile mit Dauer (`--text-xs`, `--text-muted`, `font-variant-numeric: tabular-nums`; `aria-label` aus `grid.durationAria`). Keine Zähler, keine Badges, keine Typ-Icons, kein Overlay auf dem Bild.

Alt-Text: Titel (bei leerem Titel `media.untitled`). Das Bild ist Teil des Links; Link-Name = Alt + Titel wäre doppelt, daher `alt=""` und der Titel im `figcaption` benennt den Link. Bei Beiträgen ohne Titel steht `media.untitled` im figcaption.

Raster (Spalten, Abstand, Seitenverhältnis des Bildfelds, `object-fit: cover`):

| | 375 | 768 | 1440 |
|---|---|---|---|
| Spalten | 2 | 3 | 4 (ab `64em`) |
| Abstand | `--space-4` | `--space-5` | `--space-5` |
| Bild `image` | `--ratio-image` | gleich | gleich |
| `reel` | `--ratio-reel` | gleich | gleich |
| `video` | `--ratio-video` | gleich | gleich |
| `podcast` | `--ratio-podcast` | gleich | gleich |

Grid: `grid-template-columns: repeat(var(--cols), minmax(0, 1fr))`, `--cols` lokal pro Breakpoint (2, 3 ab `48em`, 4 ab `64em`). Das Feld hat `border-radius: var(--radius-md)`, Hintergrund `--sunken` (Platzhalter, verhindert Sprung), 1px Rand `--border` (begrenzt helle Bilder auf Papier, dekorativ). Bilder werden beschnitten dargestellt, das Original bleibt auf der Beitragsseite unbeschnitten.

Zustände:

| Zustand | Darstellung |
|---|---|
| default | Feld + Titel. |
| hover (`@media (hover:hover)`) | Titel unterstrichen, Rand `--border-strong`. Kein Zoom, keine Bewegung. |
| focus-visible | Fokusring (3px, Abstand 2px) um die gesamte Karte, `border-radius: var(--radius-md)`. |
| active | Feld `opacity: 0.85` (kein Skalieren: Raster bliebe sonst unruhig). |
| ohne Thumbnail | Fläche `--sunken`, mittig Text `media.noThumb` in `--text-muted`. |
| Bild lädt nicht | gleich wie "ohne Thumbnail". |
| leer | `grid.emptyTitle` (`<h2>`) + `grid.emptyBody`, im Seitenrahmen, kein Bild, keine Aktion. |
| laden (nur Nachladen) | Button wechselt auf `grid.loadingMore`, `aria-busy`, `disabled`, Spinner wie M0. Erstes Laden ist SSR, kein Ladezustand. |
| Fehler Nachladen | `.notice-danger` `grid.loadMoreError` + Button `app.retry`; bisherige Karten bleiben. |
| Fehler Seite | `.notice-danger` `grid.error` + `app.retry`. |
| Ende | Text `grid.end` statt Button (`--text-muted`). |

Mehr laden: Button (Sekundär, `--tap`, zentriert) unter dem Raster. Nach dem Anhängen: Fokus auf den ersten neuen Karten-Link, Ansage per `aria-live="polite"` (`grid.loadedAnnounce`), Scroll-Position bleibt (kein Springen). Neue Karten ohne Eingangsanimation.

Extremfälle: Titel leer (`media.untitled`, `--text-muted`); Titel 200 Zeichen am Stück oder "Donaudampfschifffahrtsgesellschaftskapitän" (`overflow-wrap: anywhere`, `hyphens: auto`, Karte wächst nicht in die Breite); 0 Beiträge; genau 1 Beitrag (Raster bleibt linksbündig, Spaltenbreite unverändert); Reel mit extremem Seitenverhältnis (Feld bleibt fix, `cover`).

### 1.2 Typ-Navigation

`<nav class="type-nav" aria-label="grid.navLabel">` mit vier Links (Bilder, Reels, Videos, Podcasts) zu `/images`, `/reels`, `/videos`, `/podcasts` (Namen `media.typeImages` …). Immer alle vier sichtbar (vorhersagbar, auch bei leeren Bereichen). Aktiv: `aria-current="page"`, Unterstreichung 2px `--accent` plus `--weight-strong` (nicht nur Farbe). Link: min. `--tap` hoch, horizontales Padding `--space-3`.
- 375: eigene Zeile unter der Wortmarke, `flex-wrap`, kein horizontales Scrollen (bei 200 % Zoom bricht in 2 Zeilen). 
- 768/1440: in derselben Kopfzeile zwischen Wortmarke und Umschaltern.
Tab-Reihenfolge: Skip-Link, Wortmarke, Typ-Navigation, Umschalter, Inhalt.

### 1.3 Player (Beitragsseite)

Props: `type: video|reel|podcast`, `src` (signierte oder öffentliche Datei-URL, Variante `web`), `poster|cover|null`, `title`, `width`, `height`, `durationMs`. Rendert **nur** `<video controls preload="none" playsinline poster>` bzw. `<audio controls preload="none">`. Verboten (Test): Attribute `autoplay`, `loop`, `muted`; kein `play()`-Aufruf ohne Nutzeraktion; kein `preload="auto"`.
- `aria-label` = `player.label` (Titel, Typ). Inhalt zwischen den Tags: `player.unsupported`.
- Video: `width`/`height` aus DB, `aspect-ratio` gesetzt, `max-width: 100%`, `max-height: 80dvh`, `object-fit: contain`, Hintergrund `--sunken`. Reel: gleich, Breite max. `--container-narrow`, zentriert. Ohne Poster: Fläche `--sunken`, Video lädt Metadaten erst beim Klick.
- Podcast: Cover (`--ratio-podcast`, `--radius-md`, max. `--container-narrow`; ohne Cover entfällt das Bild, kein Platzhalterbild) über dem Audio-Element, Audio volle Breite bis `--container-text`, Mindesthöhe nativ.
- Zustände: default (Poster + native Play-Fläche); laden (nativ, ohne eigenes Overlay); Fehler (`error`-Ereignis): Video/Audio bleibt, darunter `.notice-danger` mit `player.error` + `player.errorBody` und Button `player.reload`, `role="alert"`. Hover/Active: nativ. Fokus: Ring um das Element.
- Reduced motion: keine eigene Animation vorhanden.
- Insel `client:visible` nur für die Fehleranzeige; die native Wiedergabe funktioniert ohne Hydration.

### 1.4 ReelViewer

Zweck: ruhiger Vollbildmodus für Reels, nur auf `/reels`. Props: `items: {publicId, title|null, src, poster|null}[]` (nur bereits geladene), `startIndex: number`, `onClose`, Auslöser-Element für Fokusrückgabe. Einstieg: Sekundärbutton `reel.open` über dem Raster (nur wenn mind. 1 Reel). Kein Einstieg über Karten (Karten bleiben normale Links).

Aufbau (`<dialog>` modal, `showModal()`, `aria-labelledby` = Positionszeile, `aria-label` `reel.dialogLabel`), Höhe `100dvh`, Hintergrund `--sunken`, Text `--text`, Safe-Area-Padding, drei Zeilen:
1. Kopfzeile: Positionstext `reel.position` (`--text-sm`, tabular), Link `reel.openPost` (zu `/p/<id>`), `.icon-btn` Schließen (`aria-label` `reel.close`, 44px).
2. Bühne: `<video controls preload="none" playsinline poster>`, `object-fit: contain`, füllt den Rest; darunter Titel (`--text-lg`, Umbruch erlaubt, bis 3 Zeilen) und vor dem ersten Abspielen Hinweis `reel.start` (`--text-muted`).
3. Fußzeile: zwei Buttons Zurück/Weiter (Sekundär, je `--tap`, Text `reel.prev`/`reel.next` plus Pfeil-Icon, ab 768 nebeneinander mit der Positionsanzeige mittig, mobil volle Breite je Button).

Verhalten:
- Öffnen: kein Autoplay, Poster sichtbar, Fokus auf den Dialogcontainer (`tabindex="-1"`), damit Pfeiltasten sofort wechseln. Hintergrund `inert`. Body-Scroll gesperrt.
- Wechsel (Pfeil links/rechts, Buttons): vorheriges Video `pause()` und `removeAttribute('src')` + `load()` (Speicher/Datenverbrauch), neues Reel zeigt nur Poster, startet nie von selbst. Nach Ende (`ended`): Stillstand, Text `reel.ended`, kein Loop, kein Auto-Weiter.
- Rand: kein Umbruch. Am ersten/letzten Reel `aria-disabled="true"` am Button (bleibt fokussierbar), Aktivierung sagt `reel.first`/`reel.last` per `aria-live="polite"`.
- Tastatur: Pfeil links/rechts wechseln, wenn der Fokus **nicht** auf dem Video oder einem Schieberegler liegt (dort bedienen Pfeile die Position, nativ); Escape schließt (nativ von `<dialog>`); Tab zyklisch im Dialog (nativ). Tasten wirken nur im geöffneten Dialog, keine globalen Kürzel (WCAG 2.1.4 erfüllt). Leertaste/Enter spielt, wenn das Video Fokus hat (nativ). Hinweis `reel.keysHint` als kleiner Text unter der Fußzeile (`--text-xs`, `--text-muted`), ab 768 sichtbar, mobil ausgeblendet (`display:none`, nicht nur visuell).
- Touch: Tippen auf das Video spielt/pausiert (nativ). Keine Wischgesten (Konflikt mit Systemgesten, Skill-Regel `gesture-alternative`); Wechsel immer über die sichtbaren Buttons.
- Schließen: Escape, Schließen-Button, Scrim-Klick entfällt (Vollbild). Pausiert und entlädt das Video, Fokus zurück auf den Auslöser.
- Ansage: Live-Region (`aria-live="polite"`, visuell versteckt) `reel.announce` bei jedem Wechsel.
- Fehler: `error` am Video → `.notice-danger` `reel.loadError` unter der Bühne, Weiter/Zurück bleiben nutzbar.
- Motion: Dialog öffnen = Opacity 0→1 in `--dur-slow` mit `--ease-out`, Schließen `--dur-base`; Reelwechsel = Crossfade der Bühne nur per Opacity `--dur-fast`, keine Verschiebung, kein Skalieren, kein Scroll-Snap. Pfeil-Tasten-Wechsel animieren nicht (Tastaturaktionen ohne Animation, M0-Regel). `prefers-reduced-motion: reduce`: alle Übergänge entfallen, Dialog erscheint sofort. Das Verhalten (kein Autoplay/Loop/Auto-Weiter) ist unabhängig von der Einstellung immer so.
- Fallback ohne JS: Einstiegsbutton entfällt (Reels öffnen als normale Beitragsseite).

Breakpoints: 375: Kopfzeile einzeilig (Positionstext links, Link in zweiter Zeile erlaubt), Bühne maximale Fläche, Fußzeile Buttons volle Breite nebeneinander; 768: Video `object-fit: contain` in der Mitte, Fußzeile zentriert, Hinweistext sichtbar; 1440: Bühne zentriert, Rest `--sunken`, Inhalt höchstens `--container-wide`.

### 1.5 UploadPanel

Props: `maxBytes: number`, `onUploaded(mediaId)`, `csrf`. Intern: Warteschlange (nacheinander, eine Datei zur Zeit), tus-Wrapper `lib/upload.ts`.

Aufbau (Abschnitt `<section aria-labelledby>` mit `<h2>` `upload.title`):
1. `<fieldset>` `upload.typeLegend` mit Hilfetext `upload.typeHelp`: Radiogruppe Bild / Reel / Video / Podcast (`media.typeImage` …), als `.radio-card`, auf 375 gestapelt, ab 768 vier in einer Zeile. Standard: Bild.
2. Dropzone: gestrichelter Rand 2px `--border-strong`, `--radius-lg`, Hintergrund `--sunken`, Padding `--space-6`, Text `upload.dropTitle`, `upload.dropOr`, Button `upload.choose` (Primär, der einzige der Ansicht), Hilfetexte `upload.limit` (`{max}` formatiert, z. B. "4 GB") und `upload.multiple`. Die Zone selbst ist **nicht** fokussierbar; die Tastatur-Alternative zu Drag&Drop ist der Button (`<input type="file" multiple>` mit `accept` passend zum Typ, per Button ausgelöst; `accept` ist nur Hilfe, der Server prüft). Auf 375 entfällt der Drag-Text (Touch hat kein Ziehen): nur Button + Hilfetext.
3. Warteschlange `<ul aria-label="upload.queueLabel">` (nur wenn nicht leer), darunter Button `upload.clearDone` (Textlink-Button, nur wenn es Erledigte gibt).
4. Live-Region (visuell versteckt, `aria-live="polite"`) für Ansagen `upload.announceDone`; Fehler stehen als `role="alert"` im jeweiligen Eintrag.

Eintrag `.upload-item` (Dateiname `overflow-wrap: anywhere`, Typ, Größe, Status, Fortschritt, Aktionen):

| Zustand | Darstellung |
|---|---|
| waiting | Text `upload.waiting`, Aktion Abbrechen. |
| uploading | `<progress>` (Höhe `--space-2`, Spur `--sunken` mit 1px Rand `--border-strong`, Füllung `--accent`, `--radius-full`) mit `aria-label` = Dateiname und `aria-valuetext` = `upload.progress`; sichtbarer Text daneben (Prozent, "1,2 von 2,6 GB", tabular). Aktionen Pausieren, Abbrechen. Anzeige-Aktualisierung höchstens 4-mal pro Sekunde; Screenreader bekommen keine Ticks. |
| paused | Füllung bleibt, Text `upload.paused`, Aktionen Fortsetzen (Sekundär), Abbrechen. |
| retrying/offline | `.notice-warning` kompakt: `upload.retrying` bzw. `upload.offline`; Fortschritt eingefroren; kein Countdown. tus versucht automatisch weiter. |
| cancel-confirm | Inline im Eintrag: `upload.cancelAsk` + Buttons `upload.cancelYes` (Danger-Umrandung) / `upload.cancelNo` (Sekundär, Fokus beim Öffnen). Kein Modal. |
| done | Haken-Icon + `upload.done`; Eintrag bleibt bis "Erledigte entfernen" oder Seitenwechsel; Verweis `media.rowEdit` zum Beitrag. |
| error | `.notice-danger` mit passender Meldung (`upload.errorTooLarge|errorType|errorEmpty|errorFailed|errorSession`), Aktionen `app.retry` (nicht bei Größe/Typ) und `upload.remove`. Größe/Typ-Fehler entstehen **vor** dem Upload (kein Netz). |
| drag-over | Dropzone: Rand 2px `--accent` durchgezogen, Hintergrund `--surface`, Text `upload.dropActive`, `aria-hidden` für die Textänderung nicht nötig (Zone ist keine interaktive Rolle). |

Aktionsbuttons als Text (`upload.pause|resume|cancel`), je mind. `--tap`, Abstand `--space-2`; `aria-label` mit Dateiname (`upload.pauseAria` …), weil mehrere Einträge gleiche Texte haben. Nach Entfernen/Abbrechen: Fokus auf den nächsten Eintrag, sonst auf `upload.choose`. Nach Abschluss Fokus unverändert.

Fortsetzen nach Neuladen: gefundene Fortschrittsdaten (tus-Fingerprint im `localStorage`, nur Dateiname/Größe/ID, keine Inhalte) → `.notice` `upload.resumeHint` über der Dropzone; Auswahl derselben Datei setzt fort. `beforeunload`-Warnung (`upload.leaveWarning`), solange etwas läuft.

Verhalten: Auswahl und Ablegen prüfen sofort Größe (`maxBytes`), Leerdatei und grobe Typpassung (Client-MIME ist nur Hinweis). Danach Eintrag und Upload-Start. Mehrere Dateien: Reihenfolge der Auswahl. Server-ID kommt von der API, nie vom Client.

Breakpoints: 375 Dropzone ohne Dragtext, Eintragsaktionen unter dem Fortschritt (gestapelt, Buttons ab 2 nebeneinander, wenn Platz); 768 Eintrag in einer Zeile (Name | Fortschritt | Aktionen, `grid`), Typwahl vierspaltig; 1440 wie 768, Panel max. `--container-text`.

### 1.6 MediaList

Props: `items: {id, publicId, type, title|null, status, error|null, visibility, thumbUrl|null, createdAt, publishedAt|null}[]`, `filters`, `nextCursor`, Callbacks `onDelete(id)`, `onRetry(id)`. Daten per Nachladen: solange mindestens ein Eintrag `uploading|processing` ist, Abfrage alle 5 Sekunden (`setTimeout`-Kette, pausiert bei `document.hidden`); sonst keine Abfrage. Keine Animation beim Statuswechsel, nur Textwechsel.

Filterzeile: zwei native `<select>` mit sichtbaren Labels (`media.filterType`, `media.filterStatus`, Option `media.filterAll`), Höhe `--tap`, `--text-base`; Änderung lädt die Liste neu (GET-Formular mit JS-Verbesserung). Fokus bleibt am Select. Ansage der Trefferzahl nicht nötig (Liste ändert sich sichtbar).

Darstellung als `<table>` (Spalten `media.colTitle|colType|colStatus|colVisibility|colDate|colActions`; Spaltenköpfe `<th scope="col">`; ab 768 sichtbar):
- Titelzelle: Thumbnail mit Breite `--space-8` mit passendem `--ratio-*`, `--radius-sm`, Titel als Link zur Bearbeitung, bei leerem Titel `media.untitled`.
- Status: `.chip` (siehe 2.1). Sichtbarkeit: `.chip` neutral mit Icon (2.1).
- Aktionen: `Bearbeiten` (Link), `Ansehen` (Link, nur wenn `ready`), `Löschen` (Button). Alle mit `aria-label` inkl. Titel (`media.editAria` …). Mindestens `--tap`, Abstand `--space-2`.
- 375: Tabelle wird zu gestapelten Karten (`display: block` an `table/tr/td`, dabei `role="table|row|cell|columnheader"` explizit setzen, damit die Semantik bleibt; Spaltenköpfe `visually-hidden`, jede Zelle mit kurzem Label vor dem Wert). Reihenfolge: Thumbnail + Titel, Chips (umbrechend), Datum, Aktionen in einer Zeile. Kein horizontales Scrollen.
- Fehlerzeile bei `failed`: unter dem Titel `media.errorUnsupported|errorCorrupt|errorProcessing` (nach `error`-Code, sonst `media.statusFailedHint`) in `--danger` mit Icon, Button `media.retry` (nicht bei `unsupported`/`corrupt`, dort nur Löschen sinnvoll).
- Verarbeitung: unter dem Titel `media.statusProcessingHint` (`--text-xs`, `--text-muted`).

Zustände: laden (nach 300 ms Text `media.loading`, `aria-busy` auf Listenbereich); leer (`media.emptyTitle` `<h3>`, `media.emptyBody`, Primärbutton-Verweis zum Upload-Bereich `upload.choose` fokussiert den Dateiwähler; kein Bild); leer wegen Filter (`media.emptyFiltered` + `media.emptyFilteredReset`); Fehler (`.notice-danger` `media.loadError` + `app.retry`, `role="alert"`); Nachladen (`media.loadMore` / `media.loadingMore`, Fokus auf erste neue Zeile); nach Löschen: `.notice-success` `media.deleted` (`role="status"`, bleibt stehen, bis der Nutzer woanders hingeht), Fokus auf diesen Hinweis; Polling-Hinweis `media.refreshHint` als `--text-xs`-Zeile unter der Liste, nur wenn gepollt wird.

Extremfälle: 500 Einträge (Seitenweise "Mehr laden", 25 pro Seite, keine Virtualisierung nötig), Titel 200 Zeichen/ein Wort, Umlaute, Dateiname statt Titel gibt es nicht (Titel Pflicht ab `ready` oder `media.untitled`), Einträge ohne Thumbnail (Fläche `--sunken` + `media.noThumb` nicht nötig: nur Fläche).

### 1.7 MediaEditForm

Props: `item` (siehe MediaList plus `description`, `width`, `height`, `durationMs`, `sizeBytes`, `url`), `csrf`. Seite `/admin/media/[id]`, `<h1>` `media.editTitle`, Rücklink `media.backTo` (Section `admin.navMedia`).

Layout: ab 1024 zwei Spalten (`aside` Vorschau und Datei-Infos links, Formular rechts, DOM-Reihenfolge = Sichtreihenfolge: Vorschau zuerst), darunter einspaltig. Formular max. `--container-text`.

Vorschau: bei `ready` Player (1.3) bzw. Bild (Display-Variante) mit `media.previewTitle` als `<h2>`; bei `processing/uploading` Fläche mit Chip und `media.statusProcessingHint`; bei `failed` Fehlertext + `media.retry`. Datei-Infos `<h2>` `media.metaTitle`: `<dl>` oder Liste mit `media.metaSize|metaDuration|metaDimensions|metaUploaded`.

Formularfelder (Reihenfolge = Tab-Reihenfolge):
1. Statusblock oben: Chip + Hinweis, bei Nicht-Fertig zusätzlich `visibility.notReadyNote`.
2. Titel (`media.fieldTitle`, Hilfe `media.fieldTitleHelp` mit `{max}`=120; Zähler `media.charsLeft` erst ab 80 % des Limits, `aria-live="polite"` gedrosselt auf Schwellen).
3. Beschreibung (`<textarea>`, mind. 4 Zeilen, vertikal veränderbar, Hilfe `media.fieldDescriptionHelp`, `{max}`=2000).
4. Sichtbarkeit (siehe 2.2).
5. Link (`visibility.linkLabel`, `readonly`-Eingabe mit Beitrags-URL aus `APP_URL`, Button `visibility.copyLink`; Rückmeldung `visibility.linkCopied`/`linkCopyFailed` per `aria-live="polite"`). Nur bei `public|unlisted|password` und `ready`; sonst Text `visibility.privateHelp`-Kurzform nicht wiederholen, Feld entfällt.
6. Aktionen: Primär `media.save`; Sekundär `media.discard` (nur wenn geändert).
7. Abgesetzter Bereich (Trenner `--border`, Abstand `--space-7`): Button `media.rowDelete` als Sekundärbutton mit Rand und Text in `--danger` (Icon), öffnet Lösch-Dialog (2.3).

Zustände: default; dirty (`media.unsaved` als `.help` über den Aktionen, `beforeunload` mit `media.unsavedLeave`); validierung bei `blur` (nicht pro Tastendruck): `media.errorTitleLong`, `media.errorDescriptionLong`, `visibility.passwordShort`, `visibility.passwordRequired`, Fehler am Feld mit Icon, `aria-invalid`, `aria-describedby`; Fehlerzusammenfassung oben bei mehreren (`errors.summary`, Ankerlinks, Fokus auf erstes ungültiges Feld); saving (Button `media.saving`, `aria-busy`, Felder `readonly`); saved (`.notice-success` `media.saved`, `role="status"`, bleibt); Serverfehler (`.notice-danger` `media.saveError` über den Aktionen, Eingaben bleiben, `role="alert"`); Beitrag nicht gefunden (`media.editNotFoundTitle|Body|Link`); laden: SSR, kein Ladezustand; Sitzung abgelaufen: Weiterleitung zum Login mit `login.sessionExpired`.
Extremfälle: Titel leer erlaubt (zeigt `media.untitled`), Titel mit 120 Zeichen ohne Leerzeichen, Beschreibung mit Zeilenumbrüchen (`white-space: pre-line`, Anzeige öffentlich ohne HTML), Umlaute.

## 2. Gemeinsame M1-Bausteine

### 2.1 Chips (Status und Sichtbarkeit)

`.chip`: `display: inline-flex`, Gap `--space-1`, Padding `--space-1` / `--space-3`, `--radius-full`, `--text-xs`, `--weight-medium`, Rand 1px in Chip-Textfarbe, SVG-Icon 16px, 1.5px Strich (wie `Icon` in `ui.tsx`). Chips sind nicht interaktiv (keine Tippfläche nötig). Nie nur Farbe: Icon **und** Text.

| Chip | Text | Icon | Farben (Text auf Hintergrund) |
|---|---|---|---|
| uploading | `media.statusUploading` | Pfeil nach oben | `--text` auf `--sunken` (14.9 / 15.8) |
| processing | `media.statusProcessing` | Sanduhr/Uhr | `--warning` auf `--warning-bg` (6.2 / 8.3) |
| ready | `media.statusReady` | Haken | `--success` auf `--success-bg` (6.1 / 8.6) |
| failed | `media.statusFailed` | Warndreieck | `--danger` auf `--danger-bg` (6.3 / 7.6) |
| public | `visibility.public` | Globus | `--text` auf `--sunken` |
| unlisted | `visibility.unlisted` | Kette | `--text` auf `--sunken` |
| password | `visibility.password` | Schlüssel | `--text` auf `--sunken` |
| private | `visibility.private` | Schloss | `--text` auf `--sunken` |

Kontrastwerte hell / dunkel gemessen (WCAG 2.x). Der Wechsel von `processing` zu `ready` ist ein Textwechsel ohne Animation. Spinner nur an der Stelle echter Wartehandlungen (Buttons), nicht im Chip: `processing` kann Minuten dauern, ein Dauer-Spinner wäre Dauer-Animation (Plan Schritt 9).

### 2.2 Sichtbarkeitswahl

`<fieldset>` mit `<legend>` `visibility.legend`; vier `.radio-card` untereinander (alle Breiten, damit der Hilfetext Platz hat), Reihenfolge Öffentlich, Nur mit Link, Mit Passwort, Privat. Jede Karte: Radio, Label (`visibility.public` …, `--weight-medium`) und **immer sichtbarer** Erklärtext (`visibility.publicHelp` …, `--text-sm`, `--text-muted`, per `aria-describedby`, kein Tooltip). Ganze Karte klickbar, mind. `--tap`. Pfeiltasten wechseln innerhalb der Gruppe, Tab verlässt sie. Die aktive Karte hat Rand 2px `--accent` plus Radio-Markierung (nicht nur Farbe).

- Bei "Mit Passwort": direkt unter der Karte (`aria-live` nicht nötig, Feld erscheint im Fluss, `aria-controls` am Radio) ein Passwortfeld mit Anzeigen/Verbergen-Button (M0-Baustein), Label `visibility.passwordLabel` (neu) bzw. `visibility.passwordChange` (wenn bereits gesetzt, leer = behalten), Hilfe `visibility.passwordFieldHelp`, `autocomplete="new-password"`, Mindestlänge 8. Wechsel weg von "Mit Passwort": Feld entfällt, Wert wird verworfen.
- Standard bei neuen Beiträgen: Privat (Plan). Vorauswahl bleibt der gespeicherte Wert.
- Hinweis `visibility.changedNote` (`.notice` Info im Warning-Stil, `role="status"`) erscheint, sobald die Auswahl vom gespeicherten Wert abweicht und der neue Wert restriktiver ist (Passwort/Privat).
- Dunkelmodus: Karten `--surface`, Rand `--border-strong`.

### 2.3 Lösch-Dialog

Native `<dialog>` modal, `aria-labelledby` `media.deleteTitle`, `aria-describedby` `media.deleteBody` (mit Titel eingesetzt, bei leerem Titel `media.untitled`). Breite `--container-narrow`, `--surface`, `--radius-lg`, `--shadow-2`, Padding `--space-5`, Scrim `--scrim`, Ebene `--z-overlay`. Buttons: `media.deleteCancel` (Sekundär, **bekommt initialen Fokus**) und `media.deleteConfirm` (Primär-Form mit Hintergrund `--danger` und Text `--on-accent`, per axe in beiden Themes prüfen), nebeneinander ab 768, mobil gestapelt; Abbrechen steht in beiden Fällen zuerst im DOM. Kein Tippen eines Namens nötig, aber nie Löschen mit Enter im Dialog ohne Fokus auf dem Löschen-Button.
Zustände: loading (`media.deleting`, beide Buttons `aria-disabled`, Dialog bleibt, Escape gesperrt); Fehler (`.notice-danger` `media.deleteError` im Dialog, Dialog bleibt offen); Erfolg (Dialog schließt, Weiterleitung zu `/admin/media` mit Hinweis `media.deleted`; auf der Listenseite: Zeile entfernt, Fokus auf Hinweis). Escape/Scrim-Klick schließen (außer beim Löschen), Fokus zurück an den Auslöser. Motion: Opacity + `scale(0.97 → 1)` `--dur-base`, `transform-origin: center` (Modal), Schließen `--dur-fast`; reduced motion nur Opacity.

## 3. Öffentliche Seiten

Rahmen wie M0 (Skip-Link, Header, `<main id="main">`, Footer). Header ergänzt um Typ-Navigation (1.2). Fokus nach Seitenwechsel auf `<h1>` (`tabindex="-1"`).

### 3.1 Typ-Seiten `/images`, `/reels`, `/videos`, `/podcasts`

`<h1>` = `media.typeImages` …. Darunter bei `/reels` der Button `reel.open`. Dann MediaGrid. Spaltenbreite des Inhalts: `--container-wide`. `<title>` nach `seo.titleTemplate`, Beschreibung `seo.descImages|descReels|descVideos|descPodcasts`. Abstand h1 zum Raster `--space-5`, Seitenabstand oben `--space-6` (mobil) / `--space-7`. Zustände siehe 1.1.

### 3.2 Startseite `/` mit Beiträgen

Hat die Instanz mindestens einen öffentlichen Beitrag: je Typ mit Beiträgen ein Abschnitt (`<section aria-labelledby>`), `<h2>` `grid.homeSection` (Typname), rechts bzw. darunter Link `grid.viewAll`; Raster zeigt höchstens eine Zeile (2/3/4 Karten je Breite, restliche per CSS `display:none` ab Spaltenzahl, nicht per JS). Abstand zwischen Abschnitten `--space-7`. Typen ohne öffentliche Beiträge entfallen. Ohne Beiträge bleibt die M0-Leerseite (`home.*`).

### 3.3 Beitragsseite `/p/<publicId>`

Reihenfolge: Rücklink `media.backTo` (zu Typ-Bereich), `<h1>` Titel (bei leerem Titel `media.untitled`), Medium, Metazeile (`media.publishedOn`, bei Video/Reel/Podcast `player.durationLabel`), Beschreibung (`--measure`, `white-space: pre-line`). Keine Zähler, kein Teilen (M2), keine "Mehr wie dies". Inhaltsbreite `--container-text`, Medium ggf. breiter.

| Typ | Medium |
|---|---|
| Bild | `<figure>` mit Display-Variante, `width`/`height` aus DB (verhindert Layoutsprung), `max-width: 100%`, `max-height: 80dvh`, `object-fit: contain`, `alt` = Titel; Breite bis `--container-wide`; Beschreibung als `figcaption` nur wenn kurz, sonst Absatz darunter. Ohne JS vollständig. |
| Video | Player 1.3, Breite bis `--container-wide`, `--ratio-video` nur wenn Maße fehlen. |
| Reel | Player 1.3, hochkant, Breite max. `--container-narrow`, zentriert; kein Vollbildbutton (Vollbild nur über `/reels`, natives Vollbild des Players bleibt). |
| Podcast | Cover + Audio-Player 1.3, Breite bis `--container-text`. |

Breakpoints: 375 Medium volle Breite, Text darunter, Gutter `--gutter`; 768 Medium zentriert, Abstand `--space-5`; 1440 Medium bis Max-Breite, Text linksbündig an der Textkante (`--container-text`).
Zustände: Beitrag nicht gefunden/privat/nicht fertig/gesperrt: **identische** 404-Seite `media.notFoundTitle`/`media.notFoundBody` + Link `media.notFoundLink` (verrät nicht, ob der Beitrag existiert); Medium-Fehler (`player.error`); Bild lädt nicht (Fläche `--sunken` + Text `media.noThumb`).
SEO-Texte (nur Kopf): Titel `seo.titleTemplate`; Beschreibung = erste 160 Zeichen der Beschreibung, sonst `seo.siteDescription`; `og:image:alt` `seo.ogImageAlt`. Bei `password`: Titel `seo.passwordTitle`, Beschreibung `seo.passwordDescription`, kein Bild.

### 3.4 Passwortseite (Sichtbarkeit `password`, ohne gültiges Cookie)

Gleiche URL `/p/<publicId>`, HTTP 200 mit Formularkarte (M0-Baustein, `--container-narrow`, mobil randlos). Zeigt **keine** Titel/Vorschau. `<h1>` `visibility.gateTitle`, Absatz `visibility.gateBody`, Passwortfeld (`visibility.gatePassword`, Anzeigen/Verbergen, `autocomplete="current-password"`, `autofocus` nicht, Fokus auf `<h1>`), Primär `visibility.gateSubmit` (volle Breite), darunter Textlink `visibility.gateHome`.
Zustände: default; loading (`visibility.gateSubmitting`, `aria-busy`, Feld `readonly`); falsch (`visibility.gateWrong` am Feld, `aria-invalid`, Passwort geleert, Fokus aufs Feld, gleiche Meldung für jeden Fehlversuch); Rate-Limit (`errors.rateLimited|rateLimitedOne`, Button deaktiviert, statische Minutenzahl, kein Ticker); abgelaufen (`.notice-warning` `visibility.gateExpired` über der Karte); Netzfehler (`errors.network` + `app.retry`); Erfolg: Seite lädt neu, zeigt Beitrag (Fokus `<h1>`). Die Seite braucht JS fürs Absenden (Plan-Annahme: Player/Interaktion brauchen JS). `X-Robots-Tag: noindex` serverseitig.

## 4. Verwaltungsseiten

### 4.1 `/admin/media`

`<h1>` `admin.mediaTitle` (bestehend). Reihenfolge: UploadPanel (`<h2>` `upload.title`), MediaList (`<h2>` `media.listLabel`) mit Filterzeile. Der Platzhaltertext `admin.mediaPlaceholder` entfällt auf dieser Seite. Breite `--container-wide` neben der Sidebar (`--sidebar-w` ab 1024). Abstand zwischen Abschnitten `--space-7`. Ladezustand beim ersten Aufruf: SSR mit Daten; Nachladen siehe 1.6.

### 4.2 `/admin/media/[id]`

MediaEditForm (1.7). `AdminLayout` `current="media"`. Rücklink oben.

## 5. Responsive-Übersicht

| | 375 | 768 | 1440 |
|---|---|---|---|
| Gutter | `--space-4` | `--space-6` | `--space-7` |
| Raster | 2 Spalten, Abstand `--space-4` | 3 Spalten, `--space-5` | 4 Spalten, `--space-5` |
| Typ-Navigation | eigene Zeile, umbrechend | Kopfzeile | Kopfzeile |
| Beitragsseite | Medium volle Breite | Medium zentriert | Medium max. `--container-wide` |
| Reel-Vollbild | Buttons volle Breite, Hinweistext aus | zentriert, Hinweistext an | zentriert |
| Admin-Liste | gestapelte Karten | Tabelle | Tabelle |
| Upload | Typwahl gestapelt, kein Dragtext | Typwahl 4 Spalten, Eintrag einzeilig | wie 768 |
| Bearbeiten | einspaltig | einspaltig | zweispaltig ab 1024 |
| Dialoge | Breite 100 % minus `--gutter`, Aktionen gestapelt | `--container-narrow`, Aktionen nebeneinander | wie 768 |

Kein horizontales Scrollen bei 320px und 200 % Zoom, Safe-Area wie M0, Querformat: Reel-Vollbild blendet Fußzeile nicht aus (Buttons bleiben erreichbar, Bühne schrumpft).

## 6. Hell/Dunkel

Nur Tokens, keine Hex-Werte. Chip-Kontraste in 2.1 für beide Themes gemessen. Fortschrittsspur (`--border-strong` auf `--bg`/`--sunken`) 3.5 / 4.2 bzw. 3.2 / 4.4 (UI-Minimum 3:1). Thumbnails: kein Abdunkeln im Dunkelmodus (Bildtreue), Rand `--border`. Reel-Vollbild nutzt `--sunken` des jeweiligen Themes statt fixem Schwarz (ruhig, kein Kinoeffekt). Dialog-Scrim `--scrim` (50 % hell, 60 % dunkel).

## 7. Tastatur, Fokus, Barrierefreiheit (M1-Ergänzung)

- Alle Aktionen per Tastatur; Fokusring aus `tokens.css` überall, auch auf Karten, Chips-Links und Dialogen. Reihenfolge = visuelle Reihenfolge.
- Raster: ein Tab-Stopp pro Karte (Link). Kein Roving-Tabindex (Listen mit vielen Links sind per Tab normal; Pfeiltasten im Raster wären ein Tastenkürzel ohne Not).
- Dialoge: nativ modal, Fokusfalle, Escape, Fokus zurück an Auslöser, `inert` im Hintergrund.
- Drag&Drop hat immer die Alternative `upload.choose`.
- Ansagen: Upload-Ereignisse und Nachladen per `aria-live="polite"`, Fehler `role="alert"`; kein Toast mit Zeitablauf.
- Status/Sichtbarkeit: Text + Icon, nie nur Farbe; Icons `aria-hidden`.
- Touch: alle Ziele mind. `--tap`, Abstand `--space-2`; Hover nie alleinige Funktion.
- Bewegung: nur Opacity/Transform, höchstens `--dur-slow`; keine Dauer-Animation (kein pulsierender Verarbeitungsstatus); `prefers-reduced-motion` entfernt Transformationen, Medien starten nie von selbst (gilt immer).
- Medien: native Controls (Untertitel/Transkripte kommen mit M2; offen als Designfrage nicht blockierend).
- Prüfung: axe auf allen Ansichten hell/dunkel bei 375/768/1440, Tastaturdurchlauf Upload bis Löschen, Reel-Vollbild nur mit Tastatur, VoiceOver-Stichprobe (Upload-Ansagen, Dialog), 200 % Zoom, reduzierte Bewegung an.

## 8. Textmapping (Kurzreferenz)

`admin.mediaTitle` bleibt Seitentitel; Typnamen kommen aus `media.type*`; Statustexte `media.status*`; Fehlercodes `error` → `media.errorUnsupported` (`unsupported`), `media.errorCorrupt` (`corrupt`), `media.errorProcessing` (alle anderen); Upload-Fehler `upload.error*`; Seitenbeschreibungen `seo.*`. Bestehende `errors.*`, `app.*`, `login.sessionExpired` werden wiederverwendet. Zahlen, Datum, Dauer und Dateigrößen formatiert über `Intl` je Sprache, nicht über Schlüssel.
