> **Ersetzt durch [m4-spec.md](m4-spec.md) (Stand 2026-11-25) und danach durch [m5-spec.md](m5-spec.md) (Stand 2026-11-26).** Die Verbote Overlay, Wischgesten und Scroll-Snap entfallen. Diese Datei bleibt nur als Verlauf stehen.

# HySocial M2: Design-Spezifikation (Teilen/Abonnieren)

Gilt zusätzlich zu `design-spec.md` (M0) und `m1-spec.md`. Raster, `.btn`, `.notice`, `.chip`, `.dialog`, `.radio-card`, `.field`, `.icon-btn`, Chips, Sichtbarkeitswahl, Lösch-Dialog, MediaGrid, TypeNav bleiben bindend. Hier steht nur, was M2 neu braucht. Texte: Präfixe `collection.`, `share.`, `picker.`, `tag.`, `episode.`, `search.`, `embed.`, `feed.`, `site.` in `copy.de.json` / `copy.en.json` (identische Schlüssel und Platzhalter; zusätzlich `admin.navShare`, `admin.shareTitle`, `seo.*` siehe Textmapping). Der Programmierer kopiert die Dateien nach `packages/i18n`.

## 0. Abweichungen und Token-Ergänzung

| Punkt | Entscheidung | Begründung |
|---|---|---|
| Skill `ui-ux-pro-max` empfiehlt Teilen-Menüs mit Social-Buttons, Zählern, Teilen-Sheet mit Netzwerk-Icons und `navigator.share` | Verworfen: nur Link, Einbettungscode, Feed-Adresse; keine Netzwerk-Buttons, keine Zähler | Projektvorgabe "ruhig, kein Druck, kein Tracking"; Netzwerk-Buttons wären Drittanfragen oder Werbung. |
| Skill empfiehlt Drag&Drop-Sortierung für Reihenfolgen | Verworfen: Hoch/Runter-Schaltflächen (Plan E12), kein Drag | Tastatur, Touch, Screenreader gleichwertig; Skill-Regel `gesture-alternative`. |
| Skill empfiehlt Live-Suche mit Vorschlägen (Autocomplete) | Verworfen: GET-Formular, Treffer nach Absenden | Rate-Limit 30/min, funktioniert ohne JS, keine Tastenanschläge an den Server. |
| Kopf-Navigation: M1 legt die Typ-Navigation ab 768 in die Kopfzeile | **Geändert:** mit sechs Einträgen (vier Typen, Sammlungen, Suche) erst ab 1024 (`64em`) in der Kopfzeile, darunter eigene Zeile | 768 px reichen für Wortmarke + 6 Links + Umschalter nicht ohne Umbruch. |
| Zähler ("12 Treffer", "5 Beiträge") | Nirgends öffentlich. Admin: nur die Auswahlanzahl im Medien-Dialog (Rückmeldung, keine Statistik) | Plan: keine Zähler. |
| Neue Tokens | **Keine.** Alle Maße aus Bestand: Cover-Vorschau `--space-9`, Positionsspalte `--space-6`, Dialogbreite `--container-text`, Seitenverhältnisse `--ratio-*`. | Nichts Passendes fehlt. |

Kontrast (aus Token-Werten berechnet, WCAG 2.x, hell / dunkel): `--accent` auf `--sunken` 7.1 / 8.8; `--text-muted` auf `--sunken` 6.3 / 7.5; `--text` auf `--sunken` 14.9 / 15.8; `--border-strong` auf `--surface` 3.7 / 3.9, auf `--sunken` 3.2 / 4.4 (UI-Minimum 3:1). Zustandsfarben wie M1 2.1.

## 1. Neue Klassen

Bestehende Klassen wiederverwenden. Neu nur: `.copy-field`, `.tag-input`, `.tag-chip`, `.tag-links`, `.order-list`, `.pick-grid`, `.pick-tile`, `.collection-list`, `.search-form`, `.feed-hint`, `.share-dialog`, `.embed` (Embed-Seite). Reihenfolge-Nummer, Titel und Aktionen der `.order-list` nutzen `.media-title`, `.row-actions`, `.chip` aus M1.

## 2. Gemeinsame Bausteine

### 2.1 CopyField (aus MediaEditForm "Link kopieren" herausgelöst und wiederverwendet)

Props: `label` (sichtbar), `value`, `copyLabel` (Buttontext), `copyAria?` (wenn der Buttontext mehrdeutig ist), `multiline?` (Einbettungscode), `describedBy?`.
Aufbau: `<label for>` darüber (`--text-sm`, `--weight-medium`), darunter Zeile: `<input readonly>` (Höhe `--tap`, `--font-mono`, `--text-sm`, `text-overflow: ellipsis` nur visuell; voller Wert per Auswahl/`select()` erreichbar) bzw. `<textarea readonly rows="4">` mit `--font-mono`, `white-space: pre-wrap`, `overflow-wrap: anywhere`; daneben Sekundärbutton (`--tap`). Rückmeldung per `aria-live="polite"` (`share.copied` / `share.copyFailed`), Text im Button wechselt nicht; Rückmeldung als `.help`-Zeile unter dem Feld, bleibt stehen, bis erneut gedrückt wird. Klick ins Feld markiert alles (`select()`), damit Handkopieren immer geht (Fallback bei fehlender Clipboard API).
- 375: Feld volle Breite, Button darunter volle Breite. 768/1440: eine Zeile, Feld `flex: 1`, Button rechts. Textarea immer volle Breite, Button darunter, ab 768 links ausgerichtet.
- Zustände: default, hover/active wie `.btn-secondary`, focus-visible Ring um Feld und Button, copied (Text in `--success` mit Haken-Icon), copyFailed (`.notice-danger` kompakt, `role="alert"`, Feld bleibt markiert), disabled entfällt (immer nutzbar).
- Extremfälle: URL mit 200 Zeichen (bricht in `<textarea>` um; in `<input>` scrollt intern, kein Seitenüberlauf), Umlaute in Hostnamen (Punycode wie geliefert).

### 2.2 MediaPicker (intern, von CollectionForm und ShareSettings genutzt)

Props: `mode: single|multi`, `title`, `description?`, `query: {types?: MediaType[], visibility?: "public", status: "ready"}`, `disabledIds: string[]` (bereits enthalten), `selected: string[]`, `confirmLabel`, `onConfirm(ids)`, `onCancel`, Auslöser für Fokusrückgabe.
Aufbau: `.dialog` (Lösch-Dialog-Regeln aus M1 2.3), Breite `--container-text`, `max-height: calc(100dvh - 2 * var(--space-5))`, Kopf (`<h2>` `title`, Schließen-`.icon-btn`), Filterzeile (nur `multi`: natives `<select>` `media.filterType`, Option `media.filterAll`), scrollbarer Mittelteil `<fieldset>` mit `<legend class="visually-hidden">` `picker.listLabel`, Fuß (Primär `confirmLabel`, Sekundär `picker.cancel`, links `.help` `picker.selected`, `aria-live="polite"`).
Kachel `.pick-tile`: `<label>`, Bild im passenden `--ratio-image` (immer 4:3, `cover`), darunter Zeile Checkbox bzw. Radio (nativ, Größe `--tap` durch Label-Fläche) + Titel (3 Zeilen, `overflow-wrap: anywhere`; leer: `media.untitled`) + bei `multi` Typname (`--text-xs`, `--text-muted`). Ausgewählt: Rand 2px `--accent` plus markierte Checkbox (nie nur Farbe). Bereits enthalten: Checkbox `checked disabled`, Text `picker.alreadyIn` (`--text-xs`).
Raster `.pick-grid`: 2 Spalten (375), 3 (768), 4 (1440), Abstand `--space-4`; Fokus Ring um die ganze Kachel.
- Tastatur: Tab zur Kachel, Leertaste wählt (nativ), Enter schickt das Formular nicht ab (Bestätigung nur über Button). `single`: Pfeiltasten wechseln (nativ Radiogruppe). Escape schließt (Auswahl verworfen). Initialer Fokus: Titel des Dialogs (`tabindex="-1"`), damit der Screenreader den Zweck hört; Fokus zurück an den Auslöser.
- Zustände: laden (nach 300 ms `media.loading`, `aria-busy`), Fehler (`.notice-danger` `media.loadError` + `app.retry`), leer (`picker.emptyTitle`/`picker.emptyBody`, optional Link `picker.emptyLink` zu `/admin/media`), Nachladen (`media.loadMore`/`media.loadingMore`, 24 pro Seite, Fokus auf erste neue Kachel, Ansage `grid.loadedAnnounce`), nichts gewählt (Primärbutton `aria-disabled="true"`, bleibt fokussierbar, Klick sagt per Live-Region `picker.nothingSelected`), saving entfällt (Bestätigung wirkt lokal).
- Motion: wie M1-Lösch-Dialog; per Tastatur geöffnet: ohne Animation (M0-Regel).

## 3. Verwaltung

Navigation (`AdminLayout`): Reihenfolge Übersicht, Medien, Sammlungen, **Teilen** (neu, `/admin/share`, Schlüssel `admin.navShare`), Einstellungen. `Sammlungen` und `Teilen` sind echte Seiten: das Textchen `admin.navSoon` entfällt für sie (nur noch bei Einstellungen). `admin.collectionsPlaceholder` wird nicht mehr genutzt (Schlüssel bleibt).

### 3.1 `/admin/collections` (CollectionList)

Props: `items: {id, publicId, title, visibility, updatedAt}[]`, `nextCursor`, Callbacks `onDelete(id)`.
Aufbau: `<h1>` `admin.collectionsTitle` (bestehend), rechts bzw. darunter Primärbutton-Link `collection.newButton` (der einzige Primär der Ansicht). Darunter `<h2>` `collection.listLabel` und Tabelle wie MediaList (1.6 M1): Spalten Titel, Sichtbarkeit (`.chip`, public/unlisted/private aus 2.1 M1), Datum (`media.colDate`, zuletzt geändert), Aktionen. Aktionen: `Bearbeiten` (Link, `collection.editAria`), `Ansehen` (Link zur öffentlichen Seite, nur bei `public|unlisted`, `collection.viewAria`), `Löschen` (Button, öffnet Lösch-Dialog 3.2, `collection.deleteAria`). Alle mind. `--tap`, Abstand `--space-2`. Keine Mengenangabe.
- 375: gestapelte Karten wie M1 (`role`-Semantik explizit), Reihenfolge Titel, Chip, Datum, Aktionen. 768/1440: Tabelle.
- Zustände: laden (nach 300 ms `collection.loading`, `aria-busy`), leer (`collection.emptyTitle` `<h3>`, `collection.emptyBody`, Link `collection.newButton`; kein Bild), Fehler (`.notice-danger` `collection.loadError` + `app.retry`, `role="alert"`), nach Löschen (`.notice-success` `collection.deleted`, `role="status"`, Fokus darauf, bleibt stehen), nach Anlegen (Weiterleitung auf Bearbeiten-Seite mit `collection.created`), Nachladen wie M1.
- Extremfälle: Titel 120 Zeichen am Stück, Umlaute, Titel mit `& < >` (escaped), 200 Sammlungen (Seiten zu 25, "Mehr laden").

### 3.2 `/admin/collections/new` und `/admin/collections/[id]` (CollectionForm)

Props: `collection?: {id, publicId, title, description, visibility, items: {mediaId, title|null, type, thumbUrl|null, visibility}[]}`, `csrf`, `maxItems: 500`. Eine Seite für Anlegen und Bearbeiten; `<h1>` `collection.newTitle` bzw. `collection.editTitle`, Rücklink `media.backTo` (Section `admin.collectionsTitle`).
Layout: einspaltig, Formular max. `--container-text`; Beiträge-Abschnitt in `--container-wide`. Reihenfolge = Tab-Reihenfolge:
1. Titel (`collection.fieldTitle`, Pflicht, Hilfe mit `{max}`=120, Zähler erst ab 80 %).
2. Beschreibung (`<textarea>`, 4 Zeilen, `{max}`=2000).
3. Sichtbarkeit: `<fieldset>` `collection.visLegend`, drei `.radio-card` untereinander (Öffentlich, Nur mit Link, Privat; Labels `visibility.public|unlisted|private`, Erklärtexte `collection.visPublicHelp|visUnlistedHelp|visPrivateHelp` immer sichtbar). Darunter `.help` `collection.noPasswordNote`. Hinweis `.notice` `visibility.changedNote` wie M1 2.2 bei restriktiverem Wechsel.
4. Beiträge (siehe 3.2.1).
5. Nur beim Bearbeiten: Link-CopyField `collection.linkLabel` (bei `public|unlisted`), Feed-CopyField `collection.feedLabel` (nur `public`; sonst Text `collection.feedOnlyPublic`). Nach dem Speichern der Sichtbarkeit aktualisiert.
6. Aktionen: Primär `collection.save`, Sekundär `media.discard` (nur wenn geändert).
7. Abgesetzter Bereich (Trenner `--border`, Abstand `--space-7`, nur beim Bearbeiten): `collection.delete` (Sekundär, Rand/Text `--danger`, Icon) öffnet Lösch-Dialog (M1 2.3-Regeln, Texte `collection.deleteTitle|deleteBody|deleteConfirm`, Abbrechen `media.deleteCancel` mit initialem Fokus, Fehler `collection.deleteError`, Erfolg: Weiterleitung auf Liste mit `collection.deleted`).

Ein Speichern sichert Felder **und** Beiträge-Reihenfolge (zwei Aufrufe PATCH + PUT items; Fehler beim zweiten: `collection.saveError`, Felder bleiben, nichts Halbes angezeigt als gespeichert).
Zustände: default; dirty (`media.unsaved` über den Aktionen, `beforeunload` mit `media.unsavedLeave`); Validierung bei `blur`: `collection.errorTitleRequired`, `collection.errorTitleLong`, `collection.errorDescriptionLong`; Fehlerzusammenfassung `errors.summary` mit Ankerlinks; saving (`collection.saving`, `aria-busy`, Felder `readonly`, Beitragsaktionen `aria-disabled`); saved (`.notice-success` `collection.saved`, `role="status"`, bleibt); Serverfehler (`.notice-danger` `collection.saveError`, `role="alert"`, Eingaben bleiben); Sammlung nicht gefunden (`collection.notFoundTitle|Body|Link`); Sitzung abgelaufen → Login mit `login.sessionExpired`.

#### 3.2.1 Beiträge ordnen (`.order-list`)

`<h2>` `collection.itemsTitle`, `.help` `collection.itemsHelp`, Button `collection.addButton` (Sekundär; öffnet MediaPicker `multi`, `status: ready`, alle Sichtbarkeiten des Besitzers, bereits enthaltene `disabledIds`). Neu hinzugefügte stehen am Ende; Ansage `collection.added`/`collection.addedOne`; Fokus auf die erste neue Zeile.
Liste `<ol aria-label="collection.itemsListLabel">`, je `<li>`:
- Positionsnummer (`--text-sm`, `tabular-nums`, Spalte `--space-6`, Text `collection.itemPosition` `visually-hidden` plus sichtbare Zahl `aria-hidden`; die `<ol>` liefert die Position bereits, daher keine Doppelansage).
- Thumbnail (Breite `--space-8`, `--ratio-image`, `--radius-sm`, ohne Thumbnail: Fläche `--sunken`), Titel (bis 3 Zeilen, `media.untitled` bei leer, `--text-muted`), Typname (`--text-xs`), Sichtbarkeits-`.chip`. Zeigt die Sammlung den Beitrag Besuchern nicht (Regel `collectionShows`: Sammlung `public` zeigt nur `public`; `unlisted` zeigt `public` + `unlisted`; bei privater Sammlung wird nichts markiert), steht darunter `collection.itemHidden` mit Warn-Icon (`--warning`, Text und Icon, nie nur Farbe).
- Aktionen (`.row-actions`, je `.icon-btn` 44 px, Abstand `--space-2`): Hoch (Pfeil nach oben), Runter (Pfeil nach unten), Entfernen (Text-Button `collection.remove`). `aria-label` je mit Titel und Position (`collection.moveUpAria`, `moveDownAria`, `removeAria`).
- Verhalten Hoch/Runter: tauscht die Zeile mit dem Nachbarn lokal; **Fokus bleibt auf demselben Button der verschobenen Zeile** (nach dem Umhängen im DOM erneut fokussieren). Am Rand `aria-disabled="true"` (bleibt fokussierbar), Aktivierung sagt `collection.first`/`collection.last`. Ansage in eigener `aria-live="polite"`-Region (visuell versteckt): `collection.moved` ("„{title}“ steht jetzt an Position {position} von {total}."). Die verschobene Zeile trägt bis zur nächsten Aktion einen 2px-Rand `--accent` (zusätzlich zur Ansage, nicht allein Farbe: Position ändert sich sichtbar). Keine Verschiebe-Animation (Tastatur-/Schnellaktion, M0-Regel; Reihenfolge ändert sich sofort).
- Entfernen: sofort lokal (bis Speichern rückgängig durch "Änderungen verwerfen"), Ansage `collection.removed`, Fokus auf den Entfernen-Button der nächsten Zeile, sonst der vorherigen, sonst auf `collection.addButton`. Kein Bestätigungsdialog (nichts geht verloren, der Beitrag bleibt).
- Zustände: leer (`collection.itemsEmpty`, kein Bild, Button `collection.addButton` bleibt), Limit erreicht (`collection.limit`, Hinzufügen `aria-disabled`), Beitrag wurde gelöscht (Zeile verschwindet beim nächsten Laden; nichts anzeigen), 500 Zeilen (keine Virtualisierung, Seite scrollt; Liste bleibt zweckmäßig).
- 375: Zeile als Karte: oben Nummer + Thumbnail + Titel; darunter Chips; darunter Aktionen in einer Zeile (Hoch, Runter, Entfernen, umbrechend). 768/1440: eine Zeile (Nummer | Thumbnail | Titel + Chips | Aktionen), Titelspalte `1fr`.

### 3.3 `/admin/share` (ShareSettings)

Props: `site: {title, description, language: de|en, author, category, explicit, cover: {mediaId, title|null, thumbUrl|null, widthPx, state: ok|notPublic|noFeedVariant|small}|null, embedPolicy: any|list|off, embedOrigins: string[]}`, `origin`, `csrf`, `feedMax: 50`. Server rendert vollständig; Speichern mit JS (Plan: Verwaltung braucht JS).
`<h1>` `admin.shareTitle`, Einführung `share.pageIntro`. Inhalt `--container-text`. Ein `<form>` mit den Abschnitten A bis C und **einem** Primärbutton `share.save`; Abschnitt D (Feeds) steht darunter, außerhalb des Formulars (nur lesen). Abstand zwischen Abschnitten `--space-7`. Abschnitte als `<section aria-labelledby>` mit `<h2>`.

**A. Show-Daten** (`share.showTitle`, `share.showIntro`): Name (Pflicht, `{max}`=120), Beschreibung (`<textarea>`, 4 Zeilen, `{max}`=2000), Sprache (natives `<select>` `share.langDe|langEn`, Standard = Sprache der Instanz), Autor (optional, `{max}`=120, Hilfe sagt "öffentlich im Feed"), Kategorie (natives `<select>`, feste Liste, erste Option `share.categoryNone`), Explicit-Checkbox `share.fieldExplicit` mit Hilfe `share.fieldExplicitHelp`. Alle Felder mit sichtbarem Label und Hilfetext, Fehler am Feld (`share.errorTitleRequired|errorTitleLong|errorDescriptionLong|errorAuthorLong`).
Kategorienliste (Anzeige übersetzt, gespeicherter Wert = englischer Apple-Name, Konstante in `lib/share.ts`): `catArts` Arts, `catBusiness` Business, `catComedy` Comedy, `catEducation` Education, `catFiction` Fiction, `catGovernment` Government, `catHealth` Health & Fitness, `catHistory` History, `catKids` Kids & Family, `catLeisure` Leisure, `catMusic` Music, `catNews` News, `catReligion` Religion & Spirituality, `catScience` Science, `catSociety` Society & Culture, `catSports` Sports, `catTechnology` Technology, `catTrueCrime` True Crime, `catTvFilm` TV & Film.

**B. Cover** (`share.coverTitle`, Hilfe `share.coverHelp` mit `{min}`=1400): links Vorschau (`--ratio-podcast`, Breite `--space-9`, `--radius-md`, Rand `--border`, `alt=""`, daneben der Titel des Bildes als Text und `share.coverCurrent`), rechts Buttons `share.coverChoose` bzw. `share.coverChange` (Sekundär, öffnet MediaPicker `single`, `types: [image]`, `visibility: public`, `status: ready`, Bestätigung `share.coverPickConfirm`) und `share.coverRemove` (Textlink-Button). Ohne Cover: Fläche `--sunken` gleicher Größe, Text `share.coverNone`.
Warnungen (`.notice-warning`, `role="status"`, direkt unter der Vorschau, erscheinen nach Laden und nach jeder Cover-Änderung; Speichern bleibt trotzdem möglich):

| Zustand | Text |
|---|---|
| kein Cover | `share.coverMissing` |
| Cover nicht mehr öffentlich | `share.coverNotPublic` |
| Variante `feed` fehlt | `share.coverNoFeed` |
| Bild zu klein (< `{min}` px, kürzere Kante) | `share.coverSmall` |

- 375: Vorschau über den Buttons (gestapelt, Buttons volle Breite). 768/1440: Vorschau links, Text und Buttons rechts.
- Picker leer: `picker.emptyTitle`/`picker.emptyBody` für Cover gleichlautend; Link `picker.emptyLink` zu `/admin/media`.

**C. Einbetten** (`share.embedTitle`, `share.embedIntro`): `<fieldset>` `share.policyLegend`, drei `.radio-card` (Überall, Nur bestimmte Seiten, Nirgends; Labels `share.policyAny|policyList|policyOff`, Erklärtexte `share.policyAnyHelp|policyListHelp|policyOffHelp` immer sichtbar, per `aria-describedby`). Aktive Karte: Rand 2px `--accent` plus Radio (nicht nur Farbe).
- Bei "Nur bestimmte Seiten": darunter (im Fluss, `aria-controls` am Radio) `<textarea>` `share.originsLabel`, 5 Zeilen, `--font-mono`, `spellcheck="false"`, `autocapitalize="off"`, Hilfe `share.originsHelp` (ein Ursprung pro Zeile, Beispiele). Wechsel weg: Feld verschwindet, Liste bleibt im Zustand erhalten (nicht gelöscht, nur nicht gesendet).
- Prüfung (identisch zur API-Regel `parseEmbedOrigins`) bei `blur` und Absenden, je Zeile; leere Zeilen und doppelte Einträge werden ignoriert. Fehler als Liste unter dem Feld: Einleitung `share.originErrorsIntro`, je Fehlzeile ein Eintrag, Feld `aria-invalid`, `aria-describedby` auf die Liste, `aria-live="polite"` beim Entstehen, bei Absenden Fokus auf das Feld.

| Eingabe | Meldung |
|---|---|
| Liste leer bei "Nur bestimmte Seiten" | `share.originEmptyList` |
| nicht `https://host[:port]` (z. B. `beispiel.de`, `javascript:…`, Leerzeichen, `;`, `,`) | `share.originInvalid` |
| `http://…` | `share.originNotHttps` |
| mit Pfad, Query oder Fragment (`https://a.de/x`) | `share.originPath` |
| nur `*` oder `*` nicht am Hostanfang | `share.originWildcard` |

- Hinweis `.notice` (Warn-Stil, `role="status"`) `share.changedNote`, sobald die Richtlinie gegenüber dem gespeicherten Wert restriktiver wird (Überall → Liste/Nirgends oder Liste → Nirgends).
- Server-400 auf Ursprünge: gleiche Zeilenmeldungen (Zeilennummer vom Server oder vom Client neu berechnet), unbekannter Fehler: `share.saveError`.

Aktionen unter C: Primär `share.save`, Sekundär `media.discard` (nur wenn geändert). Zustände wie MediaEditForm: dirty (`media.unsaved`, `beforeunload`), saving (`share.saving`, `aria-busy`, Felder `readonly`), saved (`.notice-success` `share.saved`, `role="status"`), Serverfehler (`.notice-danger` `share.saveError`, `role="alert"`, Eingaben bleiben), Fehlerzusammenfassung `errors.summary` bei mehreren Fehlern, Ladefehler `admin.loadError` + `app.retry`.

**D. Feed-Adressen** (`share.feedsTitle`, `share.feedsIntro` mit `{max}`=50): `<ul>` mit fünf Zeilen, je ein CopyField (2.1): `feed.allLabel` (`/feed.xml`), `media.typeImages` (`/feed/images.xml`), `media.typeReels`, `media.typeVideos`, `media.typePodcasts` (`/feed/podcasts.xml`). Kopier-Button sichtbar `share.copy`, `aria-label` `share.copyAria` mit dem Zeilennamen. Alle Adressen absolut aus `origin` (= `APP_URL`). Podcast-Zeile zusätzlich `share.feedsPodcastHint`; ist das Cover unvollständig (Warnung B aktiv), steht darunter `share.feedsPodcastWarn` (`--warning`, Icon, `aria-describedby` am Feld). Keine Statistik, keine Abrufe.
- 375: je Zeile Label, Feld, Button gestapelt. 768/1440: Label oben, Feld + Button nebeneinander.

### 3.4 Medium-Formular (Erweiterung MediaEditForm, M1 1.7)

Neue Felder, Tab-Reihenfolge: Titel, Beschreibung, **Tags**, **Angaben zur Folge (nur Typ Podcast)**, Sichtbarkeit, Link, Aktionen.

**Tags (TagInput)** Props: `value: string[]`, `onChange(tags)`, `max: 10`, `maxLength: 40`, `label`, `describedBy`, `error`. Normalisierung identisch zur API `normalizeTag` (Unicode NFC, klein, Leerraum zu `-`, Buchstaben/Ziffern/`-`, 1–40), Code in `lib/collections.ts`/`lib/tags.ts` geteilt mit Test.
Aufbau: `<label>` `tag.inputLabel`, Hilfe `tag.inputHelp` (immer sichtbar, `aria-describedby`), darunter Behälter `.tag-input` (Rand 1px `--border-strong`, `--radius-md`, Padding `--space-2`, Fokus-Ring am Behälter via `:focus-within`): `<ul aria-label="tag.listLabel">` mit `.tag-chip` und danach das echte `<input type="text">` (`flex: 1 1 8rem`, Höhe `--tap`, `--text-base`, `autocapitalize="off"`, `spellcheck="false"`, `enterkeyhint="done"`). Chip: Text `--text` auf `--sunken`, Rand 1px `--border-strong`, `--radius-full`, `--text-sm`, Höhe `--tap`; rechts Entfernen-Button (Mindestbreite `--tap`, X-Icon 16 px `aria-hidden`, `aria-label` `tag.removeAria`). Lange Tags (40 Zeichen) umbrechen im Chip (`overflow-wrap: anywhere`), Chip nie breiter als Behälter.
- Hinzufügen: Enter oder Komma übernimmt den Text (Komma wird nie eingegeben); Einfügen von "a, b, c" erzeugt drei Tags; Verlassen des Feldes (blur) übernimmt gültigen Text, ungültiger bleibt stehen mit Fehler. Enter im Feld sendet das Formular **nicht** ab (nur Tag-Aktion), bei leerem Feld ebenfalls nicht.
- Entfernen: Klick/Enter/Leertaste auf den Chip-Button; Backspace im leeren Feld entfernt den letzten Tag (nicht bei gehaltener Taste, `event.repeat` ignorieren). Fokus nach Entfernen auf das Eingabefeld.
- Zustände: leer (nur Feld + Hilfetext, kein "Keine Tags"-Text), mit Tags, Limit erreicht (Feld `readonly`, `aria-disabled`, Hilfe wechselt auf `tag.limitReached`, Chips bleiben entfernbar), Fehler am Feld (Rand `--danger` 2px, Icon + Text, `aria-invalid`): `tag.errorEmpty` (nach Normalisierung nichts übrig, z. B. "!!!"), `tag.errorLong`; Duplikat: still ignoriert, Ansage `tag.duplicate`; disabled (während Speichern `readonly`).
- Ansagen per `aria-live="polite"`: `tag.added`, `tag.addedFrom` (wenn die Normalisierung die Eingabe änderte, z. B. "Große Berge" → `große-berge`), `tag.removed`.
- 375: Chips umbrechen, Feld volle Breite in eigener Zeile wenn der Rest nicht reicht. 768/1440 wie 375, Behälter max. `--container-text`.

**Angaben zur Folge** (nur wenn `type = podcast`; bei anderen Typen nicht gerendert): `<fieldset>` `episode.legend`, Hilfe `episode.hint`. Felder: Staffel (`<input type="number" inputmode="numeric" min="1" max="9999" step="1">`, optional, Label `episode.season`), Folge (`episode.episode`, gleiche Regeln), Checkbox `episode.explicit` mit Hilfe `episode.explicitHelp` (44 px Zeile). Hilfe `episode.numberHelp` unter beiden Zahlfeldern. Fehler bei blur: `episode.errorNumber` (nicht ganzzahlig, < 1, > 9999). Leer = nicht gesetzt (im Feed weggelassen). 375: gestapelt; 768/1440: Staffel und Folge zweispaltig (`--space-4` Abstand), Checkbox darunter.

Dirty/saving/saved-Zustände des Formulars decken Tags und Folgenfelder mit ab. Beitragsvorschau, Link, Löschen unverändert.

## 4. Öffentliche Seiten

Rahmen wie M0/M1. `<h1>` je Seite, Fokus nach Seitenwechsel auf `<h1>` (`tabindex="-1"`), Ausnahme Suchseite mit Ergebnis (5.3).

### 4.1 Kopf-Navigation

`TypeNav` (`<nav aria-label="grid.navLabel">`) bekommt zwei weitere Einträge, **in dieser Reihenfolge**: Bilder, Reels, Videos, Podcasts, **Sammlungen** (`site.navCollections`, `/c`), **Suche** (`site.navSearch`, `/search`, mit Lupen-Icon 16 px `aria-hidden` vor dem Text, Linien wie `Icon` in `ui.tsx`). Aktiv: `aria-current="page"` auf `/c`, `/c/<id>` (Sammlungen) und `/search`; auf Tag-Seiten kein Eintrag aktiv. Sonst Regeln wie M1 1.2 (`--tap` hoch, 2px `--accent`-Unterstreichung plus `--weight-strong`).
- 375 und 768: eigene Zeile unter der Wortmarke, `flex-wrap`, kein Seitenscrollen (bei 200 % Zoom mehrzeilig). 1024+: in der Kopfzeile zwischen Wortmarke und Umschaltern; `Suche` mit `margin-inline-start: auto` am rechten Rand des Nav-Blocks.
- Tab-Reihenfolge: Skip-Link, Wortmarke, Navigation (Reihenfolge wie oben), Umschalter, Inhalt.
- Footer ergänzt um Link `site.footerFeed` (`/feed.xml`, Text-Link, neben dem Quellcode-Link). Er öffnet nur das XML; kein Icon-only.

### 4.2 Feed-Hinweis (`.feed-hint`)

Eine Zeile unter dem `<h1>` (Abstand `--space-3`): Text-Link `feed.subscribe` mit RSS-Icon (16 px, `aria-hidden`) zum passenden Feed; darunter `.help` `feed.hint` (per `aria-describedby` am Link). Auf `/podcasts` Linktext `feed.subscribePodcasts` und Hilfe `feed.podcastHint`; auf `/c/<id>` (nur `public`) `feed.subscribeCollection`; auf `/images|reels|videos` `feed.subscribe`. Nicht auf Startseite (Footer-Link genügt), Tag-, Such-, Beitragsseite (dort im Teilen-Dialog), `unlisted`-Sammlung. Kein Button, kein Badge, keine Zahl. Zustände: default, hover (Unterstrich bleibt), focus-visible Ring. Link öffnet normal (`href` auf XML), kein JS.

### 4.3 Sammlungsliste `/c` und Sammlungsseite `/c/<publicId>`

**`/c`**: `<h1>` `collection.publicTitle`, Einführung `collection.publicIntro` (`--measure`). `<ul class="collection-list" aria-label="collection.publicListLabel">`: je `<li><a>` als Karte: `--surface`, Rand 1px `--border`, `--radius-md`, Padding `--space-5` (375: `--space-4`); Titel (`h2`-Optik `--text-lg`, Serif, Umbruch erlaubt, 3 Zeilen), Beschreibung (`--text-sm`, `--text-muted`, 3 Zeilen `line-clamp`, `white-space: normal`). Kein Bild, kein Zähler, keine Metazeile. Spalten 1 (375), 2 (768), 3 (1440), Abstand `--space-4`/`--space-5`, Inhalt `--container-wide`.
- Zustände: default; hover (`@media (hover:hover)`, Titel unterstrichen, Rand `--border-strong`, keine Bewegung); focus-visible Ring um die Karte; active `opacity: 0.85`; leer (`collection.publicEmptyTitle` `<h2>`, `collection.publicEmptyBody`); Fehler (`.notice-danger` `grid.error` + `app.retry`); Nachladen wie `.grid-more` (Link `?cursor=`, mit JS Button) falls `nextCursor`.
- Extremfälle: Titel mit 120 Zeichen am Stück, kein Beschreibungstext (Karte bleibt kompakt), 1 Sammlung (linksbündig, Spaltenbreite unverändert).

**`/c/<publicId>`**: Rücklink `collection.pageBack` (zu `/c`), `<h1>` Titel, Beschreibung (`--measure`, `white-space: pre-line`), Feed-Hinweis (4.2, nur `public`), dann `<ol class="media-grid" aria-label="collection.itemsPublicLabel">` (MediaGrid aus M1 mit `numbered`, `showType`): gleichmäßiges Raster, **alle Felder im Verhältnis `--ratio-image`** (Mischtypen, `cover`, ruhiges Raster; Original bleibt auf der Beitragsseite), Karte: Bild, darunter `figcaption` mit Reihenfolgenummer (`--text-xs`, `--text-muted`, `tabular-nums`, `aria-hidden`; die `<ol>` trägt die Reihenfolge), Titel, Metazeile mit Typname (`media.typeImage|Reel|Video|Podcast`) und bei Video/Reel/Podcast Dauer, getrennt durch " · " (reiner Text, kein Badge). Die Nummer ist nur in Sammlungen sichtbar. Raster 2 / 3 / 4 Spalten wie M1, Reihenfolge exakt wie gespeichert (Zeilenumbruch von links nach rechts), kein Springen beim Nachladen.
- Zustände: leer (alle Beiträge ausgeblendet oder keine: `collection.emptyPublicTitle`/`collection.emptyPublicBody`, im Seitenrahmen); `unlisted`: kein Feed-Hinweis, serverseitig `noindex`, keine zusätzliche Kennzeichnung für Besucher; nicht gefunden/privat: identische 404 `media.notFound*` (verrät nichts); Fehler Raster wie M1.
- 375: Titel `--text-2xl`, Raster 2 Spalten; 768: 3; 1440: 4, Beschreibung linksbündig an `--container-text`.

### 4.4 Tag-Seite `/tag/<tag>`

`<h1>` `tag.pageTitle` (Tag mit `#`-freier, escaped Anzeige; sehr lange Tags umbrechen), Einführung `tag.pageIntro`, MediaGrid gemischt (`showType`, ohne Nummern, Felder `--ratio-image` wie 4.3). Kein Feed-Hinweis. Zustände: leer (`tag.emptyTitle`/`tag.emptyBody` + Link `tag.toSearch` zur Suche, ohne Verrat, ob der Tag existiert), Fehler, Nachladen wie M1, ungültiger Tag in der URL: wie leer. Raster-Label `tag.gridLabel`. Indexierung (`noindex` ja/nein) entscheidet `seo.ts`, das Design ist gleich.
Beitragsseite (3.3 M1) erhält unter der Beschreibung `<ul class="tag-links" aria-label="tag.postLabel">`: je Tag ein Link (Form wie `.tag-chip` ohne Entfernen-Button: `--text` auf `--sunken`, Rand 1px `--border-strong`, `--radius-full`, Höhe `--tap`, Abstand `--space-2`, hover Unterstrich, focus-visible Ring). Ohne Tags: Liste entfällt komplett.

### 4.5 Suchseite `/search` (SearchForm)

Props: `q: string`, `state: idle|results|empty|noTerms|error|rateLimited`, `items`, `nextCursor`, `truncated: boolean`, `maxWords: 5`, `maxLength: 100`.
Aufbau: `<h1>` `search.title`, `.help`/Absatz `search.intro`, Formular `<form role="search" method="get" action="/search" aria-label="search.formLabel">`: sichtbares `<label for>` `search.label`, Zeile mit `<input type="search" name="q" maxlength="100" enterkeyhint="search" autocomplete="off" spellcheck="false">` (Höhe `--tap`, `--text-base`, Rand `--border-strong`) und Primärbutton `search.submit` (`--tap`, der einzige Primär der Seite), darunter `.help` `search.hint` (`{max}`=5). Wert = bisheriges `q`, im Attribut escaped. Ohne JS vollständig nutzbar (Reload, kein Fetch).
- 375: Zeile aus Feld (`flex: 1 1 12rem`) und Button; wenn zu schmal, bricht der Button darunter um (volle Breite). 768/1440: eine Zeile, Formular max. `--container-text`; Ergebnisraster `--container-wide`.
- Zustände:

| Zustand | Darstellung |
|---|---|
| idle (kein `q`) | nur Formular und Einführung. |
| results | `<h2 id="results" tabindex="-1">` `search.resultsFor` (mit Suchbegriff, escaped, kein Zähler), darunter MediaGrid gemischt (4.4). Nachladen per Link `?q=…&cursor=` (`grid.loadMore`). |
| truncated (mehr als 5 Wörter oder 100 Zeichen) | `.notice` `search.truncated` über den Treffern, `role="status"`. |
| empty | `search.emptyTitle` (`<h2>`), `search.emptyBody` mit Begriff, Link/Hinweis auf Tag-Seiten entfällt. |
| noTerms (nur Sonderzeichen) | `search.noTerms` als `.notice` am Feld, `aria-invalid` am Feld, `aria-describedby`. |
| error (API/Netz) | `.notice-danger` `search.error` + Link `app.retry` (gleiche URL), `role="alert"`, Formular bleibt. |
| rateLimited (429) | `.notice-warning` `search.rateLimited`, `role="alert"`, keine Zahl, kein Countdown; Formular bleibt benutzbar. |

- Fokus: nach dem Absenden (Seitenladung mit `q`) auf `#results`-Überschrift, Zustände empty/noTerms/error/rateLimited auf die jeweilige Meldung; ohne `q` auf `<h1>`. Umsetzung über `data-focus-first`-Attribut, das die bestehende Fokuslogik der Base-Seite bevorzugt.
- Extremfälle: `q` mit `"><script>`, 100 Zeichen am Stück (Feld scrollt, Ergebnis-Überschrift umbricht), Umlaute und Emoji, leeres Absenden (Browser lässt leeres Feld durch, Seite zeigt idle), nur Leerzeichen (idle), 10 000 Zeichen (auf 100 gekürzt, `search.truncated`).

### 4.6 Teilen-Dialog auf der Beitragsseite (ShareDialog)

Props: `postUrl`, `type`, `publicId`, `title`, `visibility: public|unlisted`, `embedPolicy: any|list|off`, `origin`, `locale`. Nur bei `public` und `unlisted` und fertigem Beitrag gerendert; `password`/`private` (Passwort-Seite) zeigen den Button nicht. Ohne JS: kein Button (die Adresse steht in der Adressleiste), kein totes Bedienelement.
Auslöser: Sekundärbutton `share.open` (Icon + Text, `aria-haspopup="dialog"`, `--tap`) in der Metazeile unter dem Titel, nach der Veröffentlichungsangabe; kein Zähler, kein Netzwerk-Button.
Dialog: native `<dialog>` modal, `.dialog.share-dialog`, `aria-labelledby` `share.dialogTitle`, Breite `--container-text` (Einbettungscode braucht Platz; 375: Breite 100 % minus `--gutter`), `--surface`, `--radius-lg`, `--shadow-2`, Scrim `--scrim`, Ebene `--z-overlay`, Kopf mit `<h2>` und Schließen-`.icon-btn` (`aria-label` `share.close`). Inhalt scrollt innerhalb des Dialogs nur wenn nötig (`max-height: calc(100dvh - 2 * var(--space-5))`). Abschnitte mit `<h3>` und Trenner `--border`, Abstand `--space-5`:
1. **Link** (`share.linkTitle`): CopyField `share.linkLabel`, Button `share.copyLink`. Immer.
2. **Einbetten** (`share.embedSectionTitle`): nur wenn `embedPolicy` nicht `off`. CopyField mehrzeilig `share.embedCodeLabel`, Button `share.copyEmbed`, Hilfe `share.embedHint`; bei `list` zusätzlich `.help` `share.embedRestricted`. Code: `<iframe src="{origin}/embed/{publicId}" title="{embed.frameTitle}" width=… height=… loading="lazy" allowfullscreen></iframe>`, Größen als Konstanten in `lib/share.ts` je Typ: Video 560 × 315, Reel 315 × 560, Bild 560 × 420, Podcast 560 × 200; `title` HTML-escaped. `allow`-Attribute: keine (kein `autoplay`).
3. **Abonnieren** (`share.feedTitle`): nur bei `public` (nicht `unlisted`, da nie im Feed). CopyField `share.feedLabel` (Typ-Feed `/feed/<typ>.xml`), Button `share.copyFeed`, Hilfe `share.feedHint`, bei Podcast `share.feedPodcastHint`. Weitere Feeds: Link `feed.allLabel` ist nicht nötig (Footer).
- Tastatur: Öffnen per Enter/Leertaste, initialer Fokus auf den ersten Kopier-Button (Link), Tab zyklisch, Escape und Schließen-Button schließen, Fokus zurück auf den Auslöser; Hintergrund `inert`, Body-Scroll gesperrt. Kein Kürzel.
- Zustände: default; Kopieren (CopyField 2.1, Rückmeldung unter dem jeweiligen Feld, nicht global); Clipboard nicht verfügbar (Fallback: Feld markieren, `share.copyFailed`); Embed-Richtlinie geändert, während der Dialog offen ist (nicht beachtet, nächste Seitenladung gilt).
- Motion: Opacity + `scale(0.97 → 1)` `--dur-base`, Schließen `--dur-fast`, `transform-origin: center` (Modal); **nur wenn per Zeiger geöffnet**, per Tastatur ohne Animation (M0-Regel); `prefers-reduced-motion`: nur Opacity.
- Extremfälle: Titel 120 Zeichen mit `"` und `<` im `title`-Attribut (escaped, Test), Umlaute im Host, sehr lange URL (Textarea bricht um).

## 5. Embed-Seite `/embed/<publicId>` (EmbedPlayer)

Props: `type: image|reel|video|podcast`, `src`, `poster|cover|null`, `title|null`, `width`, `height`, `postUrl`, `siteName`, `locale`. Eigene schlanke Seite ohne `Base`-Kopf: kein Header, keine Navigation, kein Footer, kein Umschalter, kein Skip-Link-Ziel nötig, kein Skript, kein Cookie, keine `localStorage`-Nutzung (Thema folgt nur `prefers-color-scheme`, kein `data-theme`). `<html lang>` aus der Instanzsprache (`GET /api/public/site`), `<title>` = Titel des Beitrags (`media.untitled` bei leer), `<meta name="robots" content="noindex">`.
Layout: `body` ohne Rand, `min-height: 100dvh` (füllt den iframe), Raster mit zwei Zeilen `minmax(0, 1fr) auto`, Hintergrund `--bg`, Text `--text`.
- Medienzeile: `<video controls preload="none" playsinline poster>` bzw. `<audio controls preload="none">` bzw. `<img>`; nativ, **ohne `autoplay`, `loop`, `muted`** (gleiche Testregeln wie M1 1.3). Video/Reel: `width: 100%; height: 100%; object-fit: contain`, Hintergrund `--sunken`, Reel mittig, Breite so groß wie die Höhe zulässt. Bild: `<img>` `alt` = Titel (leer: `media.untitled`), `contain`, `width`/`height` aus DB. Podcast: Raster `auto 1fr`: Cover (`--ratio-podcast`, `--radius-md`, Breite `--space-9`, `alt=""`) links, `<audio>` volle Restbreite mittig; unter `30em` Breite entfällt das Cover (`display: none`), damit die Steuerung Platz hat.
- Linkzeile: Mindesthöhe `--tap`, Padding `--space-2` `--space-3`, `--text-sm`; Inhalt ein einziger Text-Link `embed.viewOn` (Ziel `postUrl`, `target="_blank"` mit `rel="noopener"`), davor der Titel (`--text-muted`, eine Zeile, `text-overflow: ellipsis`, Volltext im `title`-Attribut und im zugänglichen Namen des Links). Kontrast `--text-muted` auf `--bg` 6.9 / 7.3.
- 375: Linkzeile bleibt einzeilig, Titel schrumpft per Ellipsis, Link `embed.viewOn` nie abgeschnitten. 768/1440: unverändert (iframe-Größe bestimmt der Einbettende; Seite füllt jede Größe).
- Zustände: default (Poster/Cover, native Play-Fläche); laden (nativ); Medienfehler (natives Verhalten; bei fehlender Wiedergabe `player.unsupported` im Element, keine eigene Fehler-Insel, spart JS); nicht verfügbar (`password`/`private`/nicht fertig/unbekannt/Richtlinie `off`): **identische** Seite `<h1>` `embed.unavailableTitle`, `embed.unavailableBody`, Link `embed.openSite` zur Startseite, HTTP 404; verrät den Grund nicht; Fokus: kein Skript, daher kein Fokussprung. hover/active: nativ; focus-visible: Ring am Link und an den nativen Steuerelementen.
- Barrierefreiheit: `<main>` als einziges Landmark, genau ein `<h1>` (Titel, bei Medien nur als `visually-hidden`), Link-Fokus erreichbar, native Medientasten, iframe-`title` kommt vom Einbettungscode (`embed.frameTitle`).
- Bewegung: keine. `prefers-reduced-motion` irrelevant, nichts bewegt sich außer den nativen Steuerelementen.

## 6. Responsive-Übersicht

| | 375 | 768 | 1440 |
|---|---|---|---|
| Kopf-Navigation | eigene Zeile, umbrechend | eigene Zeile | Kopfzeile (ab 1024) |
| Sammlungsliste | 1 Spalte | 2 Spalten | 3 Spalten |
| Sammlungsseite / Tag / Suche (Raster) | 2 Spalten, Nummer sichtbar nur in Sammlungen | 3 | 4 |
| Suchformular | Feld + Button, Button umbrechend | eine Zeile | eine Zeile |
| Admin Sammlungen | gestapelte Karten | Tabelle | Tabelle |
| Beiträge-Reihenfolge | Karte pro Zeile, Aktionen darunter | eine Zeile | eine Zeile |
| Picker-Raster | 2 Spalten | 3 | 4 |
| Cover-Abschnitt | gestapelt | Vorschau links | wie 768 |
| Feed-Adressen | Label, Feld, Button gestapelt | Feld + Button | wie 768 |
| Teilen-Dialog | Breite 100 % minus `--gutter` | `--container-text` | wie 768 |
| Embed-Seite | füllt den iframe; Podcast ohne Cover unter `30em` | wie 375 | wie 375 |

Kein horizontales Scrollen bei 320 px und 200 % Zoom; Safe-Area wie M0; Querformat: Dialoge scrollen intern, Aktionen bleiben erreichbar.

## 7. Hell/Dunkel

Nur Tokens, keine Hex-Werte. Pick-Kacheln, Chips, Copy-Felder, Dialoge nutzen `--surface`/`--sunken`/`--border-strong`; ausgewählte Kachel Rand 2px `--accent` (gegen `--surface` 8.3 / 7.8) plus markierte Checkbox, also nie nur Farbe. Fehler-/Warnmeldungen mit `.notice-*`. Thumbnails ohne Abdunkeln. Embed-Seite folgt dem System-Thema, ohne Umschalter.

## 8. Tastatur, Fokus, Barrierefreiheit (M2-Ergänzung)

- Alle Aktionen per Tastatur; Reihenfolge ändern nur mit Buttons (Hoch/Runter), kein Drag. Fokus bleibt bei der verschobenen Zeile; jede Verschiebung wird per `aria-live="polite"` angesagt.
- Tag-Eingabe: Enter/Komma fügt hinzu, Backspace im leeren Feld entfernt, Chips über Tab erreichbar, nie Tastenkürzel ohne Fokus im Feld.
- Dialoge (Teilen, Medienauswahl, Löschen): nativ modal, Fokusfalle, Escape, Fokus zurück an den Auslöser, `inert` im Hintergrund.
- Suchformular mit `role="search"`, sichtbarem Label, Fehler am Feld; Zustandsmeldungen `role="alert"` (Fehler/Rate-Limit) bzw. `role="status"` (Hinweise).
- Zustände nie nur Farbe: Warnungen (Cover, versteckter Beitrag) haben Icon und Text; Chips Icon und Text.
- Touch: alle Ziele mind. `--tap`, Abstand `--space-2`; Chip-Entfernen-Buttons haben die volle Höhe `--tap`.
- Medien: `autoplay`/`loop`/`muted` nirgends (Test auch für Embed-Seite); `preload="none"`.
- Prüfung: axe auf allen Ansichten hell/dunkel bei 375/768/1440; Tastaturdurchlauf: Sammlung anlegen, Beitrag hinzufügen, Reihenfolge ändern, speichern; Tag-Eingabe; Cover wählen; Einbettungsrichtlinie wechseln; Teilen-Dialog; Suche; Embed-Seite nur per Tastatur; VoiceOver-Stichprobe (Verschiebe-Ansage, Tag-Ansagen, Dialoge); 200 % Zoom; reduzierte Bewegung an.

## 9. Textmapping (Kurzreferenz)

Sichtbare Namen: `admin.navShare`, `admin.shareTitle`; Sammlungen `collection.*`; Teilen/Show-Daten/Cover/Embed/Feeds `share.*`; Auswahl `picker.*`; Tags `tag.*`; Folge `episode.*`; Suche `search.*`; Embed-Seite `embed.*`; Feed-Hinweise `feed.*`; Kopf/Footer `site.*`. Wiederverwendet aus Bestand: `media.type*`, `media.untitled`, `media.backTo`, `media.colTitle|colDate|colActions|colVisibility`, `media.filterType|filterAll`, `media.loading|loadError|loadMore|loadingMore`, `media.unsaved|unsavedLeave|discard`, `media.deleteCancel`, `media.notFound*`, `visibility.public|unlisted|private`, `visibility.changedNote`, `grid.navLabel|loadMore|loadedAnnounce|error`, `player.unsupported|error|label`, `errors.summary`, `admin.collectionsTitle`, `admin.loadError`, `app.retry`, `login.sessionExpired`. Zahlen, Datum, Dauer über `Intl`. Anrede "du", keine Ausrufezeichen. SEO-Texte (nur Kopf): Sammlungsliste `collection.seoListDescription`, Sammlung `collection.seoDescription`, Tag `tag.seoDescription`; Titel nach `seo.titleTemplate`.

## 10. Offene Designfragen (nicht blockierend, Annahme gilt)

1. Sammlungs-Feed bei `unlisted`: Annahme Plan-konform "kein Feed" (Adresse in der Verwaltung nur bei `public`). Ändert sich das, ändert sich nur 3.2 Nr. 5 und 4.2.
2. Maximalwerte Show-Daten (Name 120, Beschreibung 2000, Autor 120): Annahme wie Medien-Formular; die API muss dieselben Werte nutzen und den Platzhalter `{max}` füttern.
3. Embed-Standardgrößen (4.6) sind Konstanten und lassen sich später in der Verwaltung konfigurierbar machen (nicht in M2).
