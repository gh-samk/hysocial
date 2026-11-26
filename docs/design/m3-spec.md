> **Ersetzt durch [m4-spec.md](m4-spec.md) (Stand 2026-11-25) und danach durch [m5-spec.md](m5-spec.md) (Stand 2026-11-26).** Die Verbote Overlay, Wischgesten und Scroll-Snap entfallen. Diese Datei bleibt nur als Verlauf stehen.

# HySocial M3: Design-Spezifikation (Betrieb)

Gilt zusätzlich zu `design-spec.md` (M0), `m1-spec.md`, `m2-spec.md`. Bindend bleiben: Richtung (ruhig, redaktionell, kein Druck), `.btn`, `.notice(-danger|-success|-warning)`, `.field`, `.help`, `.chip`, `.radio-card`, `.icon-btn`, `.dialog`, `.switch`, `Field`/`Button`/`Notice`/`Icon` aus `ui.tsx`, Zustandsregeln, Motion-Regeln (Tastaturaktionen ohne Animation, `prefers-reduced-motion`), Touch >= `--tap`, Abstand `--space-2`. Hier steht nur, was M3 neu braucht. Texte: Präfixe `account.`, `reauth.`, `theme.`, `data.`, `export.`, `import.`, `backup.`, `stats.`, `notFound.`, `error.` in `copy.de.json` / `copy.en.json` (219 neue Schlüssel, gleiche Schlüssel und Platzhalter). Der Programmierer kopiert die Dateien nach `packages/i18n`. Wiederverwendet: `setup.recovery*` (Kopieren, Herunterladen, Bestätigung), `share.langDe|langEn`, `media.type*`, `media.untitled`, `media.unsaved|unsavedLeave|discard`, `admin.settingsTitle`, `admin.loadError`, `app.retry|showPassword|hidePassword|required`, `errors.rateLimited|rateLimitedOne|network|server|passkeyCancelled|passkeyUnsupported|passwordShort|passwordLong|passwordMismatch|summary`, `login.*` (Anmeldeziel).

## 0. Abweichungen, Tokens

| Punkt | Entscheidung | Begründung |
|---|---|---|
| Skill `ui-ux-pro-max` (Charts): Diagrammbibliothek, Hover-Tooltips, anklickbare Legende, Einblend-Animation | Verworfen: Balken aus Tokens (reines HTML/CSS), keine Tooltips, keine Legende zum Schalten, keine Animation. Exakte Werte stehen in Zusammenfassung und Tabelle | Plan E12 (keine Bibliothek), Skill-Regeln `tooltip-keyboard`/`data-table` verlangen ohnehin die Tabelle; Hover darf nie alleinige Funktion sein. |
| Skill: Export mit eigenem Fortschrittsbalken | Verworfen für den Download selbst: Fortschritt und Abbruch macht die Download-Anzeige des Browsers. In der Seite gibt es Fortschritt/Abbruch für "Vorbereiten" und für den Import-Upload | E4: nativer Download ohne Blob im Speicher (GB-Dateien). Ein eigener Balken bräuchte die File System Access API (nur Chrome). |
| Skill: Toasts für Erfolg | Verworfen: bleibende `.notice-success` im Fluss (`role="status"`) | M0-Regel "keine Toasts mit Zeitablauf für wichtige Inhalte". |
| Skill: Palette aus Produktvorschlag (Rot/Orange-Akzente) | Verworfen: drei eigene, gemessene Farbwelten (Abschnitt 6) | Rot = Dringlichkeit, M0 sperrt es für Fehler. |
| Mehrere Formulare auf einer Seite (Einstellungen) | Je Formular ein Primärbutton. Listenaktionen (Passkey hinzufügen, Codes erzeugen, Entfernen) sind Sekundär | M0 "ein Primär je Ansicht" gilt je Formular/Abschnitt. |
| Neue Tokens | **Keine.** Diagrammhöhe `--space-9`, Balkenabstand `--space-1`, Dialogbreite `--container-narrow`, Vorschaufeld `--space-8` hoch. Skins überschreiben nur vorhandene Farb-Tokens (Abschnitt 6) | Nichts Passendes fehlt. |

## 1. Routen und Navigation

| Route | Inhalt | Komponenten |
|---|---|---|
| `/admin/settings` | Anmeldung (Passkeys, Passwort, Codes), Instanz (Name, Sprache, Farbwelt, Zählen) | `AccountSettings`, `InstanceSettings` (enthält `ThemePicker`) |
| `/admin/data` | Export, Import, Sicherungen | `DataPanel` (ExportPanel, ImportPanel, BackupList) |
| `/admin/media/[id]` | neuer Abschnitt "Statistik" zwischen Formular und Löschbereich | `StatsPanel scope="media"` |
| `/admin` (Übersicht) | Abschnitt "Statistik" unter der Überschrift, nur wenn mindestens ein Beitrag existiert | `StatsPanel scope="instance"` |
| `/404` (per `Astro.rewrite`), `/500` | eigene Statusseiten | `NotFound` (Variante `server` für 500) |

`AdminLayout`: Reihenfolge Übersicht, Medien, Sammlungen, Teilen, **Daten** (`data.nav`, `/admin/data`), Einstellungen. Das Badge `admin.navSoon` entfällt vollständig, `admin.settingsPlaceholder` wird nicht mehr genutzt (Schlüssel bleibt).

Hydration: alle Inseln `client:load` (Verwaltung braucht JS, wie M1/M2). Server rendert Überschriften, Einleitung und Sprungnavigation ohne JS.

## 2. Gemeinsame Bausteine

### 2.1 ReauthDialog (wiederverwendbar)

Props:

| Prop | Typ | Bedeutung |
|---|---|---|
| `open` | boolean | steuert `showModal()`/`close()` |
| `title`, `body` | string | Standard `reauth.title`/`reauth.body`; Aufrufer setzt den konkreten Zweck (`export.reauthTitle`, `import.reauthTitle`, `account.codesReauthTitle`, `account.removeTitle`) |
| `confirmLabel` | string | Standard `reauth.confirm`; bei Löschen `account.removeConfirm` |
| `tone` | `default` \| `danger` | `danger`: Bestätigen als `.btn-danger-outline`, kein Primär (Skill `destructive-emphasis`) |
| `hasPassword` | boolean | vom Server gerendert (Konto hat Passwort-Credential) |
| `onSubmit(password)` | `Promise<{ok:true} \| {ok:false, reason:"wrong"\|"rateLimited"\|"network"\|"other", minutes?:number}>` | der Aufrufer führt die eigentliche Aktion mit Header `x-reauth-password` aus |
| `onClose()` | | Abbruch, Fokus zurück |
| `returnFocusTo` | Element | Auslöser (bei entferntem Auslöser: nächste Zeile bzw. Abschnittsüberschrift) |

Ablaufregel (`lib/reauth.ts`, `withReauth(action)`): Aktion zuerst **ohne** Passwort versuchen. Antwortet die API `403 reauth` (frische Sitzung <= 10 min fehlt), öffnet sich der Dialog; Absenden wiederholt die Aktion mit Passwort. Antwortet sie mit dem Passwort erneut `403 reauth`, ist es falsch (`wrong`). Bei frischer Sitzung erscheint der Dialog nie. Bei Import prüft die API Re-Auth vor dem Lesen des Bodys (sonst würde ein großer Upload umsonst beginnen).

Aufbau: natives `<dialog>` modal, `.dialog`, Breite `--container-narrow`, `aria-labelledby` (Titel `<h2>`), `aria-describedby` (Text), Schließen-`.icon-btn` (`aria-label` `reauth.closeAria`). Inhalt: Text, `Field type="password"` mit Label `reauth.password`, `autocomplete="current-password"`, Anzeigen/Verbergen (`app.showPassword`), darunter `.dialog-actions` (mobil gestapelt, Bestätigen oben; ab 768 nebeneinander, Abbrechen links): `reauth.cancel` (Sekundär), Bestätigen (Primär bzw. Danger).

Variante `hasPassword=false` (nur Passkeys, Sitzung zu alt): kein Feld. Titel `reauth.expiredTitle`, Text `reauth.expiredBody`, Primär `reauth.signInAgain` (Link auf `/login?next=<aktuelle Seite>`), Sekundär `reauth.cancel`.

Zustände:

| Zustand | Darstellung |
|---|---|
| default | Feld leer, Bestätigen `aria-disabled="true"` bis Eingabe (bleibt fokussierbar, Klick leer: Feldfehler `errors.required`) |
| busy | Bestätigen `aria-busy`, Text `reauth.confirming`, Spinner, Feld `readonly`, Abbrechen bleibt aktiv |
| wrong | Feld `aria-invalid`, Rand `--danger` 2px, Fehler unter dem Feld `reauth.wrong` (Icon + Text, `role="alert"`), Feld geleert, Fokus ins Feld |
| rateLimited | `.notice-danger` `errors.rateLimited` (`{minutes}`; 1: `errors.rateLimitedOne`), Bestätigen `aria-disabled` bis Ablauf (statisch, kein Ticker) |
| network / other | `.notice-danger` `errors.network` bzw. `errors.server`, Eingabe bleibt |
| success | Dialog schließt sofort, Passwort aus dem Speicher gelöscht, Rückmeldung kommt vom Aufrufer (kein zweiter Hinweis) |

Tastatur: initialer Fokus auf das Passwortfeld (kurzer Zweck, ein Feld); Enter sendet; Escape schließt (Eingabe verworfen); Tab zyklisch, Hintergrund `inert`; Fokus zurück an den Auslöser. Passwort nie in URL, Storage, Log. Passwortmanager erlaubt (`autocomplete`).

Motion: wie M1-Lösch-Dialog (Opacity + `scale(0.97 -> 1)`, `--dur-base`, Modal bleibt `transform-origin: center`); per Tastatur ausgelöst ohne Animation; `prefers-reduced-motion`: nur Opacity.

Breakpoints: 375 Breite 100 % minus `--gutter`, Aktionen gestapelt; 768/1440 `--container-narrow`, Aktionen nebeneinander. Extremfälle: Passwort 256 Zeichen (Feld scrollt intern), langer Titel mit Name des Passkeys (umbricht, `overflow-wrap: anywhere`).

### 2.2 RecoveryCodes (Anzeige neuer Codes)

Wiederverwendung der Setup-Bausteine (M0 3.1 "Wiederherstellungscodes"): Warn-Block, `<ol aria-label="setup.recoveryListLabel">` in `--font-mono`, `--text-lg`, `--sunken`, 1 Spalte (375) / 2 Spalten (ab 768), Kopieren (`setup.recoveryCopy`, Rückmeldung `setup.recoveryCopied`/`recoveryCopyFailed`), Herunterladen (`setup.recoveryDownload`, Datei `setup.recoveryFileName`), Checkbox `setup.recoveryConfirm`. Props: `codes: string[]`, `onDone()`. Unterschiede zu Setup: Einleitung `account.codesNewIntro`; Abschlussbutton `account.codesDone` (Sekundär, `aria-disabled` bis angehakt, Klick davor `setup.recoveryNeedConfirm`); `beforeunload` solange nicht bestätigt; Codes nie in URL, Storage, Log. Nach `onDone`: Liste verschwindet aus dem DOM, `.notice` `account.codesHidden` (`role="status"`), Fokus auf diesen Hinweis.

## 3. Einstellungen `/admin/settings`

`<h1>` `admin.settingsTitle`, Einleitung `account.intro`, darunter `<nav aria-label="account.jumpLabel">` mit zwei Ankerlinks (`account.sectionSignIn`, `account.sectionInstance`; Text-Links, `--tap`, nebeneinander umbrechend). Inhalt `--container-text`. Zwei `<section aria-labelledby>` mit `<h2>`, Abstand `--space-7`; darin Unterabschnitte mit `<h3>`, Trenner `--border`, Abstand `--space-6`. Fokus nach Seitenwechsel auf `<h1>`.

### 3.1 AccountSettings (Abschnitt "Anmeldung")

Props: `credentials: {id, kind: passkey|password, label|null, createdAt, lastUsedAt|null}[]` (SSR-Startwert, danach `GET /api/auth/credentials`), `hasPassword`, `csrf`, `passkeySupported`. Enthält `PasskeyList`, Passwortformular, Codes-Bereich. Jeder Unterabschnitt arbeitet eigenständig; Fehler eines Teils betreffen die anderen nicht.

#### PasskeyList (`<h3>` `account.methodsTitle`, Hilfe `account.methodsIntro`)

Props: `items` (wie oben), `onAdd()`, `onRemove(id)`, `busyId|null`, `state: ready|loading|error`, `passkeySupported`.
Aufbau: `<ul aria-label="account.listLabel">`, je `<li>` (Karte: `--surface`, Rand 1px `--border`, `--radius-md`, Padding `--space-4`): Icon (Schlüssel bzw. Schloss, 20px, `aria-hidden`), Name (`--weight-medium`; Passkey: Label oder `account.passkeyUnnamed`; Passwort: `account.kindPassword`), Metazeile (`--text-xs`, `--text-muted`): Typ `account.kindPasskey`, `account.addedOn`, `account.lastUsedOn` bzw. `account.neverUsed`, getrennt durch " · " (Text, kein Badge), Aktion `account.remove` (Sekundär-Textbutton, Rand/Text `--danger`, `--tap`, `aria-label` `account.removeAria` mit Name). Daten über `Intl.DateTimeFormat`.
Darunter Sekundärbutton `account.passkeyAdd` (Icon +, `aria-expanded`, `aria-controls`). Aktiviert er, öffnet sich im Fluss (kein Dialog) ein Block: Feld `account.passkeyLabelField` (optional, 40 Zeichen, Hilfe `account.passkeyLabelHelp`, Fehler `account.passkeyLabelLong`), Primär `account.passkeyCreate`, Sekundär `reauth.cancel`. Ablauf: `withReauth` -> Geräteabfrage (`account.passkeyCreating`, `aria-busy`) -> Erfolg `.notice-success` `account.passkeyAdded`, Block schließt, Liste lädt neu, Fokus auf die neue Zeile. Abbruch am Gerät: `errors.passkeyCancelled` inline, Block bleibt offen. Nicht unterstützt: Button `aria-disabled="true"` mit Grund `errors.passkeyUnsupported` per `aria-describedby`.

Entfernen: Klick öffnet den bestehenden Lösch-Dialog (M1 2.3-Regeln, `tone=danger`) mit `account.removeTitle`/`account.removeBody` (`{name}`), Bestätigen `account.removeConfirm`, Abbrechen `reauth.cancel` mit initialem Fokus. Danach `withReauth` (Passwort nur falls Sitzung nicht frisch; dann **derselbe** Dialog wechselt auf die Passwortabfrage statt eines zweiten). Erfolg: Zeile verschwindet, `.notice-success` `account.removed` (`role="status"`, bleibt), Fokus auf diese Meldung. Letzte Möglichkeit (`items.length === 1`): `account.remove` hat `aria-disabled="true"`, Text `account.removeLast` steht sichtbar unter der Zeile (`aria-describedby`); API `409` zeigt denselben Text.

| Zustand | Darstellung |
|---|---|
| loading | Text `account.listLoading` nach 300 ms, `aria-busy`, kein Skeleton |
| error | `.notice-danger` `account.listError` + `app.retry` |
| removing | Zeile `aria-busy`, Button `reauth.confirming`, andere Aktionen `aria-disabled` |
| removeError | `.notice-danger` `account.removeError` unter der Liste (`role="alert"`) |
| leer | tritt nicht auf (mindestens eine Möglichkeit, Serverregel) |

Extremfälle: Label 40 Zeichen ohne Leerzeichen und Umlaute (umbricht in der Karte), 10 Passkeys (Seite scrollt, keine Virtualisierung), Datum fehlt (`lastUsedAt` null: `account.neverUsed`).

#### Passwort ändern (`<h3>` `account.passwordTitle`, Einleitung `account.passwordIntro`)

Nur wenn `hasPassword`. Sonst nur `account.passwordNone` als `.help` (Annahme: Passwort nachträglich einrichten ist nicht Teil von M3). Formular (`--container-narrow`): `Field` `account.passwordCurrent` (`autocomplete="current-password"`), `account.passwordNew` (`new-password`, Hilfe `account.passwordNewHelp`), `account.passwordRepeat`; Primär `account.passwordSave`. Das aktuelle Passwort ist die Re-Auth, kein Dialog nötig. Validierung bei `blur`: `errors.required`, `errors.passwordShort|passwordLong|passwordMismatch`; Fehlerzusammenfassung `errors.summary`.

| Zustand | Darstellung |
|---|---|
| default | drei leere Felder, Primär aktiv |
| saving | `account.passwordSaving`, `aria-busy`, Felder `readonly` |
| wrong | Feld "aktuell" `aria-invalid`, `account.passwordWrong` (Icon + Text), Fokus ins Feld, Feld geleert |
| rateLimited | `.notice-danger` `errors.rateLimited` |
| error | `.notice-danger` `account.passwordError`, Eingaben bleiben |
| success | Formular wird ersetzt durch `.notice-success` `account.passwordChanged` und Primär-Link `account.passwordToLogin` (`/login`); **kein** Auto-Redirect, Fokus auf den Hinweis (alle Sitzungen sind beendet) |

#### Wiederherstellungscodes (`<h3>` `account.codesTitle`)

Text `account.codesIntro`, `.notice-warning` `account.codesWarn` (Icon + Text). Sekundär `account.codesRegenerate` -> ReauthDialog (`account.codesReauthTitle`/`account.codesReauthBody`, `tone=default`). Während der Anfrage Button `account.codesGenerating`. Erfolg: `RecoveryCodes` (2.2) ersetzt den Button, Fokus auf dessen Überschrift (`account.codesNewTitle`, `tabindex="-1"`). Fehler: `.notice-danger` `account.codesError` (alte Codes gelten weiter), Button bleibt. Die Antwort trägt `Cache-Control: no-store`; Klartext lebt nur im Komponentenzustand.

### 3.2 InstanceSettings (Abschnitt "Instanz")

Props: `profile: {title, language: de|en, theme: standard|warm|kontrast, statsEnabled}`, `csrf`. Ein `<form>`, Primär `account.instanceSave`, Sekundär `media.discard` (nur wenn geändert). Gesendet wird `PATCH /api/settings/site` nur mit geänderten Feldern. Reihenfolge = Tab-Reihenfolge:

1. `account.fieldName` (Pflicht, `{max}` = 120, Hilfe `account.fieldNameHelp`, Fehler `account.errorNameRequired|errorNameLong`). Dasselbe Feld wie "Show-Name" unter Teilen.
2. `account.fieldLanguage` (natives `<select>`, `share.langDe|share.langEn`, Hilfe `account.fieldLanguageHelp`).
3. `ThemePicker` (3.3).
4. Zählen: Checkbox-Zeile `account.statsLabel` (`--tap`, `role` nativ), Hilfe `account.statsHelp` per `aria-describedby`, **immer sichtbar**.

Zustände: default; dirty (`media.unsaved`, `beforeunload` mit `media.unsavedLeave`); saving (`account.instanceSaving`, `aria-busy`, Felder `readonly`); saved (`.notice-success` `account.instanceSaved`, bleibt, Fokus bleibt auf dem Button); Serverfehler (`.notice-danger` `account.instanceError`, `role="alert"`, Eingaben bleiben); Validierung bei `blur` und Absenden, Fehlerzusammenfassung `errors.summary`; Ladefehler `admin.loadError` + `app.retry`. Nach Erfolg setzt die Komponente `document.documentElement.dataset.skin` auf den neuen Wert, der Wechsel gilt sofort ohne Neuladen. Ändert sich die Sprache, bleibt die Oberfläche der Verwaltung in der aktuellen Sprache (persönliche Wahl per Umschalter); nur Besucher-Standard und Feeds ändern sich.

### 3.3 ThemePicker

Props: `value: standard|warm|kontrast`, `onChange(value)`, `readOnly`, `name`.
Zwei Gruppen in einem Abschnitt `<h3>` `theme.title`:

**Farbwelt der Instanz** (`<fieldset>` Legende `theme.skinLegend`, Hilfe `theme.skinHelp`): drei `.radio-card` untereinander (375) bzw. nebeneinander in drei Spalten (ab 768, `grid`, Abstand `--space-4`). Jede Karte: natives Radio, Name (`theme.standard|warm|kontrast`), Beschreibung (`theme.*Help`, immer sichtbar, `aria-describedby`), darüber **Vorschaufeld** (`aria-hidden="true"`, Höhe `--space-8`, `--radius-md`, Rand 1px `--border`): trägt `data-skin="<wert>"`, Fläche `--bg`, darin eine `--surface`-Karte mit Beispieltext `theme.sample` (`--text`, `--font-serif`), eine zweite Zeile in `--text-muted` und ein kleines Feld in `--accent` mit `--on-accent`. Das Vorschaufeld folgt dem aktuellen Hell/Dunkel-Modus des Betrachters (Selektoren in Abschnitt 6.3). Ausgewählt: Rand 2px `--accent` plus markiertes Radio (nie nur Farbe). Es gibt **keine** Live-Vorschau der ganzen Seite vor dem Speichern (kein Flackern, keine Überraschung); die Wirkung zeigt das Vorschaufeld.

**Hell, Dunkel oder System** (`<div role="group">` Legende `theme.modeLegend`, Hilfe `theme.modeHelp`): bestehende `.switch`-Schaltgruppe mit `data-theme-set` (`app.themeSystem|themeLight|themeDark`, `aria-pressed`), gleiche Logik und gleicher `localStorage`-Schlüssel wie `Switchers`. Wirkt sofort, ohne Speichern, nur für diesen Browser.

Zustände: default, hover (`@media (hover:hover)`, Rand `--text-muted`), focus-visible (Ring um die ganze Karte), checked, disabled/`readOnly` während Speichern. Fehler: ungültiger Wert kommt vom Server nur bei Manipulation; Anzeige `account.instanceError`.
Tastatur: Pfeiltasten wechseln innerhalb der Radiogruppe (nativ), Tab verlässt die Gruppe. Bewegung: keine.
Extremfälle: Beschreibung in Englisch/Deutsch unterschiedlich lang (Karten wachsen, gleiche Höhe per `grid`), 200 % Zoom (Karten stapeln), `forced-colors`: Skins greifen nicht (Systemfarben), Vorschaufeld zeigt Systemfarben, Rand bleibt sichtbar.

### 3.4 Responsive Einstellungen

| | 375 | 768 | 1440 |
|---|---|---|---|
| Rahmen | Inhalt volle Breite, Gutter `--space-4` | `--container-text`, Gutter `--space-6` | `--container-text` neben fester Sidebar |
| Sprungnavigation | umbrechend | eine Zeile | eine Zeile |
| Passkey-Karte | Name und Meta gestapelt, Entfernen darunter volle Breite | Name/Meta links, Entfernen rechts | wie 768 |
| Passwort-/Instanzformular | volle Breite, Primär volle Breite | `--container-narrow`, Primär links | wie 768 |
| ThemePicker | 3 Karten untereinander, Vorschau über dem Text | 3 Spalten | 3 Spalten |
| Codes | 1 Spalte, Buttons gestapelt | 2 Spalten, Buttons nebeneinander | wie 768 |

## 4. Daten `/admin/data`

`<h1>` `data.title`, Einleitung `data.intro`, Sprungnavigation (`data.jumpLabel`; Links auf `export.title`, `import.title`, `backup.title`). Drei `<section aria-labelledby>` in dieser Reihenfolge, Inhalt `--container-text`, Abstand `--space-7`. `DataPanel` ist die Insel um alle drei und stellt **einen** `ReauthDialog` für Export und Import bereit.

### 4.1 ExportPanel

Props: `estimateBytes?: number`, `hasPassword`, `csrf`. `<h2>` `export.title`, Einleitung `export.intro`. Danach Liste (`<ul>`, Icons Haken/Strich, `--text-sm`): `export.includes`, `export.excludes`, `export.passwordNote`, `export.skippedNote`. Größenhinweis `.help` `export.sizeHint` (`{size}` per `Intl`, ca.) bzw. `export.sizeUnknown`. Primär `export.start` (einziger Primär des Abschnitts).

Ablauf: Klick -> `withReauth(POST /api/export/ticket)` -> `ReauthDialog` (`export.reauthTitle`/`export.reauthBody`) nur wenn nötig -> Ticket -> Download startet nativ (`<a href download>` per Skript geklickt, nie `fetch`/Blob). Ticket erscheint nie im sichtbaren DOM oder Verlauf.

| Zustand | Darstellung |
|---|---|
| default | Beschreibung + Primär |
| preparing | Button `aria-busy`, Text `export.preparing`, daneben Sekundär `export.cancel` (bricht die Ticket-Anfrage per `AbortController`), Live-Region `polite` |
| cancelled | `.notice` `export.cancelled`, Primär wieder aktiv |
| started | `.notice-success` `export.started` + `.help` `export.startedHelp`, Button `export.again` (Sekundär) |
| busy (429) | `.notice-warning` `export.busy`, Primär wieder aktiv |
| rateLimited (5/Stunde) | `.notice-danger` `errors.rateLimited` mit Minuten |
| error | `.notice-danger` `export.error` (`role="alert"`) + `app.retry` |
| reauth wrong/expired | Verhalten des Dialogs (2.1) |

Nach `started` bleibt der Hinweis stehen, bis erneut gestartet wird (Hinweis, nicht Toast). Fokus nach `started`: auf den Hinweis.

### 4.2 ImportPanel

Props: `maxBytes` (aus `MAX_IMPORT_MB`), `settingsDefault: boolean` (an auf leerer Instanz), `hasPassword`, `csrf`. `<h2>` `import.title`, Einleitung `import.intro`, Hinweise (`<ul>`): `import.noteAdditive`, `import.noteProcessing`, `import.noteNever`.

Zustandsfolge (nur ein Schritt sichtbar, Wechsel mit Fokus auf die neue Überschrift/Meldung, `tabindex="-1"`):

| Schritt | Darstellung |
|---|---|
| 1 idle | Sekundär `import.choose` (löst verstecktes `<input type="file" accept=".tar,application/x-tar">` aus, **kein** Drag&Drop: Tastatur/Touch gleichwertig), `.help` `import.chooseHelp` (`{max}` per `Intl`) |
| 2 checking | `import.checking`, `aria-busy`. Der Browser liest nur die ersten Bytes per `File.slice` (TAR-Kopf von `manifest.json`, danach das Manifest, höchstens 16 MB), **ohne Upload**, ohne etwas auszuführen |
| 3 report | **Prüfbericht** (`<h3>` `import.reportTitle`, Einleitung `import.reportIntro`): `<dl>` mit `import.fileLabel` (Dateiname, `overflow-wrap: anywhere`), `import.reportSize`, `import.reportExported` (Datum), `import.reportApp`, `import.reportMedia` (Unterzeilen `import.reportMediaLine` je Typ mit `media.type*`, Zahl `tabular-nums`; reine Information, keine Wertung), `import.reportCollections`, `import.reportSettings` (`import.reportSettingsYes|No`). Ergebnis `.notice-success` `import.reportOk` **oder** blockierende Fehler (unten). Darunter Checkbox `import.optSettings` (nur wenn Einstellungen enthalten; Standard `settingsDefault`; Hilfe `import.optSettingsHelp`), Primär `import.start`, Sekundär `import.change` |
| 4 uploading | `<progress>` (Stil wie M1 UploadPanel) mit `aria-label` `import.progressAria`, `aria-valuetext` `import.progress` (`{done}`, `{total}` in MB/GB), sichtbarer Text daneben (`tabular-nums`, Aktualisierung höchstens 4-mal pro Sekunde, Screenreader ohne Ticks), Titel `import.uploading`, Sekundär `import.cancel` (ein Klick, kein Bestätigungsdialog: Abbruch ist folgenlos, serverseitig alles zurückgerollt) |
| 5 processing | Upload fertig, Server arbeitet: `<progress>` ohne Wert (unbestimmt, **statisch** bei `prefers-reduced-motion`), Text `import.processing`, Abbrechen bleibt |
| 6 done | `.notice-success` `import.doneTitle` + `import.doneBody`, Primär-Link `import.doneLink` (`/admin/media`), Sekundär `import.another` (zurück zu 1) |
| error | `.notice-danger` (`role="alert"`, Fokus) mit `import.errorsTitle`, Liste je Ursache (siehe Fehlerabbildung), Zusatzzeile `import.nothingImported`, Sekundär `import.change`, Primär `app.retry` nur bei Netzwerk-/Serverfehlern |
| cancelled | `.notice` `import.cancelled`, zurück zu Schritt 3 (Datei bleibt gewählt) |

Fehlerabbildung (`lib/ops.ts`): Client vor dem Upload: leere Datei `import.errorEmpty`; Format/TAR-Kopf falsch `import.errorNotArchive`; Manifest nicht lesbar/nicht erster Eintrag `import.errorManifest`; `version` unbekannt `import.errorVersion`; Datei > `maxBytes` `import.errorTooLarge` (`{max}`). Server: `400` `import.errorInvalid`; `413` `import.errorTooLarge`; `422` `import.errorVersion`; `507` bzw. Platzmangel `import.errorSpace`; `403 reauth` Dialog; `429` `errors.rateLimited`; Abbruch der Verbindung `import.errorNetwork`; sonst `import.errorGeneric`. Liefert die API mehrere Befunde, zeigt die Liste höchstens 10 Zeilen (Ursache + Pfad in `<code>`), danach `import.errorsMore` (`{count}`). Blockierende Fehler vor dem Upload verhindern `import.start` (Button nicht gerendert, nicht nur disabled).

Re-Auth: `import.start` -> `withReauth` (`import.reauthTitle`/`import.reauthBody`) -> Upload per `fetch` mit `ReadableStream` bzw. XHR-Fortschritt. `beforeunload` mit `import.leaveWarning`, solange Schritt 4 oder 5 läuft. Während 4/5 sind Auswahl und Optionen `inert`.

Extremfälle: Dateiname 200 Zeichen am Stück (umbricht), 20 GB (Größe als "20 GB" per `Intl`), Manifest mit 100 000 Medien (Bericht zeigt nur Summen), Umlaute im Dateinamen.

### 4.3 BackupList

Props: `items: {createdAt, sizeBytes}[]` (neueste zuerst; mindestens der letzte Lauf aus `status.json`), `keep: number`, `canRunNow: boolean`, `state: loading|ready|error`. `<h2>` `backup.title`, Einleitung `backup.intro` (`{keep}`), drei `.help`-Absätze: `backup.scopeNote`, `backup.sameDiskNote`, `backup.confidentialNote`. **Kein Download, kein Dateiname, kein Pfad** (E9).
Liste: `<table>` ab 768 (Spalten `backup.colDate`, `backup.colSize`, `<caption class="visually-hidden">` `backup.listLabel`), 375 als `<ul>` mit Zeilen "Zeitpunkt, darunter Größe" (`role` explizit). Zeit per `Intl.DateTimeFormat` (lokal), Größe `tabular-nums`. Zeigt höchstens die 14 neuesten (`BACKUP_KEEP` ist meist 7); bei mehr schneidet die Komponente ab, ohne Zusatztext.
Aktion: Sekundär `backup.runNow` (nur `canRunNow`).

| Zustand | Darstellung |
|---|---|
| loading | `backup.loading` nach 300 ms, `aria-busy` |
| error | `.notice-danger` `backup.loadError` + `app.retry` |
| leer | `backup.emptyTitle` (`<h3>`) + `backup.emptyBody`, `backup.runNow` bleibt |
| ready | Liste |
| stale (neueste Sicherung älter als 2 Tage) | `.notice-warning` `backup.stale` (Icon + Text, `role="status"`) über der Liste |
| running | `backup.runNow` `aria-busy`, Text `backup.running`, Liste bleibt |
| runDone | `.notice-success` `backup.runDone`, Liste lädt neu, Fokus auf Hinweis |
| runError | `.notice-danger` `backup.runError` (`role="alert"`) |

Extremfälle: 0 Sicherungen, 365 Aufbewahrungen (abgeschnitten), Größe 0 B.

### 4.4 Responsive Daten

| | 375 | 768 | 1440 |
|---|---|---|---|
| Rahmen | volle Breite | `--container-text` | `--container-text` |
| Export/Import-Buttons | volle Breite, Primär über Sekundär | nebeneinander, links | wie 768 |
| Prüfbericht | `<dl>` Label über Wert | zweispaltig (Label links `--space-9`) | wie 768 |
| Fortschritt | Zahl unter dem Balken | Zahl rechts neben dem Balken | wie 768 |
| Backups | Karten | Tabelle | Tabelle |

## 5. Statistik (StatsPanel)

Props: `scope: media|instance`, `type?: image|reel|video|podcast` (steuert, ob Wiedergaben gezeigt werden: nur Video, Reel, Podcast), `series: {day: "YYYY-MM-DD", views: number, plays: number}[]` (API liefert nur vorhandene Tage; `lib/ops.ts` füllt auf 30 Tage mit 0 auf, älteste links), `totals: {views, plays}`, `last30: {views, plays}`, `top?: {mediaId, title|null, type, views}[]` (nur `instance`, höchstens 5), `statsEnabled`, `state: loading|ready|error`.

Ort: `media`: Abschnitt `<h2>` `stats.title` zwischen Formular und Löschbereich (`--container-text`); `instance`: Abschnitt `<h2>` `stats.title` auf der Übersicht unter der `<h1>`.

Aufbau (von oben):
1. `.help` `stats.intro` (Hinweis "anonym, keine Personendaten", immer sichtbar), `stats.retention`, `stats.notCounted`.
2. Kennzahlen als `<dl>`, zwei Spalten (Insgesamt, Letzte 30 Tage), je Zeile Label (`stats.views`, bei Wiedergabetypen zusätzlich `stats.plays`) und Zahl (`--text-xl`, `--font-serif`, `tabular-nums`, `Intl`). Keine Prozent, keine Trendpfeile, keine Vergleiche, keine Farbwertung.
3. Je Metrik ein Diagramm: `<h3>` (`stats.chartViews` bzw. `stats.chartPlays`), darunter **Balken** (`aria-hidden="true"`): Raster aus 30 Spalten (`grid-template-columns: repeat(30, minmax(0, 1fr))`, Abstand `--space-1`), Höhe `--space-9`, Fläche `--surface` mit Grundlinie 1px `--border-strong`; je Tag ein Balken, `height: calc(var(--share) * 100%)` (`--share` = Wert / Maximum, 0 bis 1, inline als Datenwert), Füllung `--accent`, `--radius-sm` oben; Wert > 0 hat mindestens `--space-1` Höhe, Wert 0 zeigt nur die Grundlinie. Achsenbeschriftung: erster, mittlerer, letzter Tag (`--text-xs`, `--text-muted`, `Intl`, `justify-content: space-between`). Keine Y-Achse, kein Raster, keine Hover-Werte, keine Animation.
4. Sichtbare Zusammenfassung (`--text-sm`, **die** zugängliche Fassung des Diagramms, da die Balken `aria-hidden` sind): `stats.chartSummary` (`{label}`, `{total}`, `{day}`, `{max}`).
5. `<details>` mit `<summary>` `stats.tableToggle` (Tastatur: Enter/Leertaste, Mindesthöhe `--tap`): `<table>` mit `<caption>` `stats.tableCaption`, Spalten `stats.colDay`, `stats.colViews`, (`stats.colPlays`), 30 Zeilen, neueste oben, `tabular-nums`, `<th scope="row">` je Tag. Standardmäßig zu.
6. Nur `instance`: `<h3>` `stats.topTitle`, `<ol aria-label="stats.topLabel">` mit höchstens 5 Zeilen: Titel als Link auf `/admin/media/<id>` (`aria-label` `stats.topEntry`, Titel leer: `media.untitled`), Typname (`--text-xs`, `--text-muted`), Zahl rechts (`tabular-nums`, danach `visually-hidden` `stats.colViews`), darunter dünner Balken (Höhe `--space-1`, `--accent` auf `--sunken`, Breite = Anteil am Spitzenwert, `aria-hidden`).

| Zustand | Darstellung |
|---|---|
| loading | `stats.loading` nach 300 ms, `aria-busy`, Platz reserviert (Mindesthöhe `--space-9`), kein Shimmer |
| error | `.notice-danger` `stats.loadError` + `app.retry` |
| leer (keine Zeilen) | `stats.emptyTitle` (`<h3>`) + `stats.emptyBody`, keine Diagramme, keine Kennzahlen, Hinweis 1 bleibt |
| ausgeschaltet mit Daten | `.notice` `stats.disabledNote` + Link `stats.disabledLink` (`/admin/settings#stats-switch`, Anker am Zählen-Schalter), Daten wie gewohnt |
| ausgeschaltet ohne Daten | `.notice` `stats.disabledEmpty` + Link |
| nur ein Tag mit Werten | Diagramm zeigt einen Balken, Zusammenfassung korrekt |
| alle Werte 0 in 30 Tagen, aber Summe > 0 | Diagramm zeigt nur die Grundlinie, Zusammenfassung "0 in 30 Tagen" |
| große Zahlen (1 234 567) | `Intl`, `overflow-wrap: anywhere`, Kennzahlen umbrechen unter 375 px in eine Spalte |

Typen: Bild zeigt nur Aufrufe. Embed, eigener Besuch, Bots zählen nicht (Hinweis `stats.notCounted`). Zähler erscheinen **nie** öffentlich.

Responsive: 375 Kennzahlen untereinander, Balken volle Breite (30 Spalten bleiben, Abstand `--space-1`), Tabelle in `<details>` volle Breite; 768 Kennzahlen zweispaltig, beide Diagramme untereinander; 1440 wie 768, Top-5 in `--container-text`. Kontrast: `--accent` auf `--surface` und auf `--sunken` >= 3:1 in allen Farbwelten (Abschnitt 6.2).

## 6. Farbwelten (Skins)

### 6.1 Prinzip

`<html data-skin="standard|warm|kontrast">` (von `Base.astro` aus `/api/public/site`, Ausfall der API: ohne Attribut = Standard). `standard` benötigt **keine** Überschreibung, es sind die Tokens aus `tokens.css`. `warm` und `kontrast` überschreiben **nur Farb-Tokens** der Liste unten, jeweils für Hell und Dunkel. Schrift, Abstände, Radien, Schatten, Scrim, Bewegung bleiben unverändert. Hell/Dunkel/System bleibt der Besucherumschalter (`data-theme`) und kombiniert sich frei mit jeder Farbwelt. Nicht überschrieben: `--scrim`, `--shadow-*`. `forced-colors` und `prefers-contrast` ändern die Auswahl nicht automatisch.

### 6.2 Tokenwerte und Kontrast

Überschriebene Tokens je Farbwelt und Modus (`(=)`: unverändert gegenüber Standard, also nicht neu zu setzen):

| Token | Warm hell | Warm dunkel | Kontrast hell | Kontrast dunkel |
|---|---|---|---|---|
| `--bg` | `#fbf3ea` | `#1a1410` | `#ffffff` | `#000000` |
| `--surface` | `#fffdf9` | `#241c16` | `#ffffff` (=) | `#0a0a0a` |
| `--sunken` | `#f3e8da` | `#130e0b` | `#eeeeee` | `#1a1a1a` |
| `--text` | `#261c14` | `#f1e7db` | `#000000` | `#ffffff` |
| `--text-muted` | `#5e4c3d` | `#b9a693` | `#383838` | `#d4d4d4` |
| `--accent` | `#8a3a10` | `#eba878` | `#003d99` | `#8cbcff` |
| `--accent-hover` | `#6f2d0b` | `#f3c19c` | `#002a6b` | `#b3d3ff` |
| `--on-accent` | `#ffffff` (=) | `#2a1408` | `#ffffff` (=) | `#000000` |
| `--border` | `#e6d6c3` | `#3a2e24` | `#6e6e6e` | `#8a8a8a` |
| `--border-strong` | `#86705a` | `#92806c` | `#4a4a4a` | `#b0b0b0` |
| `--danger` | (=) | (=) | `#8a1007` | `#ffa59b` |
| `--danger-bg` | (=) | (=) | `#ffffff` | `#000000` |
| `--success` | (=) | (=) | `#0b4d24` | `#9be3b4` |
| `--success-bg` | (=) | (=) | `#ffffff` | `#000000` |
| `--warning` | (=) | (=) | `#5c3d00` | `#ffd27a` |
| `--warning-bg` | (=) | (=) | `#ffffff` | `#000000` |
| `--focus-ring` | `#8a3a10` | `#eba878` | `#003d99` | `#ffd84d` |

Namen für die Oberfläche: Standard ("Ruhiges Petrol auf Papier"), Warm ("Terrakotta auf hellem Sand"), Hoher Kontrast ("Schwarz und Weiß mit kräftigem Blau", `--border` bewusst sichtbar, Hinweisflächen ohne Tönung, Zustandsrand und Icon tragen die Bedeutung).

**Formel** (WCAG 2.x): je Kanal `c = Wert/255`, linear `c' = c/12,92` falls `c <= 0,03928`, sonst `((c + 0,055)/1,055)^2,4`; Luminanz `L = 0,2126 R' + 0,7152 G' + 0,0722 B'`; Verhältnis `(L_hell + 0,05) / (L_dunkel + 0,05)`. Beispiele Warm hell: `L(#fbf3ea) = 0,9055`, `L(#261c14) = 0,0129` -> Text auf `--bg` `(0,9055 + 0,05)/(0,0129 + 0,05) = 15,2`; `L(#8a3a10) = 0,0847` -> Akzent auf `--bg` `0,9555/0,1347 = 7,1`; `L(#86705a) = 0,1739` -> Rand-UI auf `--bg` `0,9555/0,2239 = 4,3`. Kontrast dunkel: `L(#ffd84d) = 0,7091` auf `#000000` -> `0,7591/0,05 = 15,2`. Alle Werte der Tabelle unten wurden mit dieser Formel für jedes Paar berechnet (nicht geschätzt); Standard stimmt mit den dokumentierten M0-Werten überein (Text 16,2 / 15,2).

Gemessene Verhältnisse. Soll: Text >= 4,5:1; Nicht-Text (Rand von Eingaben, Fokusring, Balken) >= 3:1. Spalten: Standard hell/dunkel, Warm hell/dunkel, Kontrast hell/dunkel.

| Paar | Soll | Std h | Std d | Warm h | Warm d | Kon h | Kon d |
|---|---|---|---|---|---|---|---|
| `--text` auf `--bg` | 4,5 | 16,2 | 15,2 | 15,2 | 14,9 | 21,0 | 21,0 |
| `--text` auf `--surface` | 4,5 | 17,2 | 14,0 | 16,4 | 13,7 | 21,0 | 19,8 |
| `--text` auf `--sunken` | 4,5 | 14,9 | 15,8 | 13,8 | 15,7 | 18,1 | 17,4 |
| `--text-muted` auf `--bg` | 4,5 | 6,9 | 7,3 | 7,4 | 7,8 | 11,7 | 14,2 |
| `--text-muted` auf `--surface` | 4,5 | 7,3 | 6,7 | 8,0 | 7,1 | 11,7 | 13,4 |
| `--text-muted` auf `--sunken` | 4,5 | 6,3 | 7,5 | 6,7 | 8,2 | 10,1 | 11,7 |
| `--accent` auf `--bg` | 4,5 | 7,8 | 8,5 | 7,1 | 9,0 | 9,9 | 10,8 |
| `--accent` auf `--surface` | 4,5 | 8,3 | 7,8 | 7,7 | 8,3 | 9,9 | 10,1 |
| `--accent` auf `--sunken` | 4,5 | 7,1 | 8,8 | 6,4 | 9,5 | 8,5 | 8,9 |
| `--accent-hover` auf `--bg` | 4,5 | 10,5 | 10,6 | 9,3 | 11,2 | 13,6 | 13,7 |
| `--accent-hover` auf `--surface` | 4,5 | 11,1 | 9,7 | 10,1 | 10,3 | 13,6 | 12,9 |
| `--on-accent` auf `--accent` | 4,5 | 8,3 | 7,7 | 7,8 | 8,7 | 9,9 | 10,8 |
| `--on-accent` auf `--accent-hover` | 4,5 | 11,1 | 9,5 | 10,2 | 10,7 | 13,6 | 13,7 |
| `--danger` auf `--bg` | 4,5 | 6,8 | 8,5 | 6,6 | 8,4 | 9,7 | 11,1 |
| `--danger` auf `--surface` | 4,5 | 7,2 | 7,9 | 7,1 | 7,8 | 9,7 | 10,5 |
| `--danger` auf `--danger-bg` | 4,5 | 6,3 | 7,6 | 6,3 | 7,6 | 9,7 | 11,1 |
| `--success` auf `--bg` | 4,5 | 6,5 | 9,9 | 6,3 | 9,8 | 10,0 | 14,0 |
| `--success` auf `--surface` | 4,5 | 6,9 | 9,1 | 6,8 | 9,0 | 10,0 | 13,2 |
| `--success` auf `--success-bg` | 4,5 | 6,1 | 8,6 | 6,1 | 8,6 | 10,0 | 14,0 |
| `--warning` auf `--bg` | 4,5 | 6,5 | 9,8 | 6,3 | 9,7 | 9,9 | 14,8 |
| `--warning` auf `--surface` | 4,5 | 6,9 | 9,0 | 6,8 | 8,9 | 9,9 | 13,9 |
| `--warning` auf `--warning-bg` | 4,5 | 6,2 | 8,3 | 6,2 | 8,3 | 9,9 | 14,8 |
| `--border-strong` auf `--bg` (UI) | 3 | 3,5 | 4,2 | 4,3 | 4,8 | 8,9 | 9,7 |
| `--border-strong` auf `--surface` (UI) | 3 | 3,7 | 3,9 | 4,6 | 4,4 | 8,9 | 9,1 |
| `--border-strong` auf `--sunken` (UI) | 3 | 3,2 | 4,4 | 3,9 | 5,0 | 7,6 | 8,0 |
| `--focus-ring` auf `--bg` (UI) | 3 | 7,8 | 8,5 | 7,1 | 9,0 | 9,9 | 15,2 |
| `--focus-ring` auf `--surface` (UI) | 3 | 8,3 | 7,8 | 7,7 | 8,3 | 9,9 | 14,3 |
| `--focus-ring` auf `--sunken` (UI) | 3 | 7,1 | 8,8 | 6,4 | 9,5 | 8,5 | 12,6 |
| `--accent` auf `--sunken` (UI, Balken) | 3 | 7,1 | 8,8 | 6,4 | 9,5 | 8,5 | 8,9 |
| `--accent` auf `--surface` (UI, Auswahlrand, Balken) | 3 | 8,3 | 7,8 | 7,7 | 8,3 | 9,9 | 10,1 |

Alle 6 Varianten (3 Farbwelten × Hell/Dunkel) bestehen. Nicht geprüft werden `--border` (rein dekorativer Trenner, Standard 1,3:1; Kontrast-Farbwelt 5,1 / 6,1) und Schatten. Der Test `tokens-contrast.test.ts` prüft genau diese 30 Paare je Farbwelt und Modus (6 Varianten, 180 Prüfungen) und liest `tokens.css`; Grenzen 4,5 bzw. 3.

### 6.3 Umsetzung in `tokens.css` (Programmierer)

Selektormuster je Farbwelt `<s>` (`warm`, `kontrast`); Reihenfolge **nach** den Standard-Blöcken, damit gleiche Spezifität gewinnt. Das Attribut kann auf `:root` **und** auf einem Vorschaufeld stehen, deshalb nicht nur `:root`:

```css
/* hell */
[data-skin="<s>"] { /* Tokens Hell */ }
/* dunkel, System */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"])[data-skin="<s>"],
  :root:not([data-theme="light"]) [data-skin="<s>"] { /* Tokens Dunkel */ }
}
/* dunkel, erzwungen */
:root[data-theme="dark"][data-skin="<s>"],
:root[data-theme="dark"] [data-skin="<s>"] { /* Tokens Dunkel */ }
```

Vorschaufelder (`ThemePicker`) setzen zusätzlich `background: var(--bg); color: var(--text)` selbst, weil `body` die Token nicht erbt. `standard` bekommt keinen Block.

## 7. Statusseiten

### 7.1 NotFound (`/404`, Status 404)

Props (Astro): `locale`, `variant: notFound|server` (Variante `server` für `500.astro` mit `error.*` statt `notFound.*`, ohne Link zur Suche). Rendert in `Base` (öffentlicher Rahmen mit Kopf, Navigation, Footer) mit `<meta name="robots" content="noindex">`, `<title>` = `notFound.title` plus `seo.titleTemplate`. Inhalt (`--container-text`, oben `--space-7` / 768 `--space-8` / 1440 `--space-9`):
1. `<p>` `notFound.code` (`--text-xs`, `--text-muted`, `tabular-nums`).
2. `<h1>` `notFound.title` (Serif, Fokus nach Laden per `tabindex="-1"`).
3. Absatz `notFound.body` (`--measure`).
4. Aktionen: Primär-Link `notFound.home` (`.btn .btn-primary`, `--tap`), Text-Link `notFound.search` (`/search`). 375: gestapelt, Primär volle Breite; ab 768 nebeneinander.

Regeln: **Kein** Hinweis, ob etwas existiert (gleicher Text für unbekannte Adresse, `private`-Beitrag, `/admin/<unbekannt>` ohne Anmeldung); nichts aus der URL im Inhalt (kein Echo des Pfads, keine Anfrage-ID), dadurch gleiche Seitenlänge. Bei `/admin/*` erscheint **nicht** die Verwaltungs-Shell (kein Leck über den Anmeldestatus). Keine Illustration, kein Zähler, keine Animation. Zustände: nur default; hover/focus-visible der Links wie M0.
Texte mit Umlauten und langem Wort im Footer ändern die Länge nicht, da statisch.

### 7.2 500 (`pages/500.astro`)

Gleiche Struktur wie 7.1 mit `error.code`, `<h1>` `error.title`, `error.body`, Primär-Button `error.reload` (`location.reload()`, nur mit JS; ohne JS entfällt er) und Link `error.home`. Rendert **ohne API-Aufruf** (Standard-Farbwelt, Wortmarke `app.name`, keine Navigation mit Daten), damit die Seite auch bei ausgefallener API erscheint. Keine Details, keine Stacktraces, keine IDs, `noindex`, Status 500.

## 8. Tastatur, Fokus, ARIA (M3-Ergänzung)

| Bereich | Regel |
|---|---|
| Reihenfolge | Skip-Link, Shell, Sprungnavigation, Abschnitte in Lesereihenfolge, Primäraktion je Abschnitt am Ende |
| Dialoge | `ReauthDialog`, Lösch-Dialog Passkey: natives `<dialog>`, Fokusfalle, `Esc`, `inert` im Hintergrund, Fokus zurück an den Auslöser |
| Fokus nach Aktion | Erfolg: auf die Erfolgsmeldung (`tabindex="-1"`), Fehler: auf die Fehlermeldung bzw. das erste ungültige Feld, Schrittwechsel Import: auf neue Überschrift |
| Live-Regionen | Erfolg/Info `role="status"`; Fehler `role="alert"`; Fortschritt Import ohne Ticks (nur Start, Ende, Fehler) |
| Diagramm | Balken `aria-hidden`; Zusammenfassung sichtbar; Tabelle in `<details>` per Tastatur; Hover nie nötig |
| Kontrolle | Passkey-Entfernen mit `aria-label` inklusive Name; Fortschritt mit `aria-label` und `aria-valuetext` |
| Skins | Fokusring >= 3:1 in allen 6 Varianten; Zustände nie nur Farbe (Icon + Text) |
| Touch | alle Ziele >= `--tap`, Abstand `--space-2`; Datei wählen per Button (kein Drag&Drop) |
| Bewegung | keine eigene Animation außer Dialog (Opacity + Scale 0.97 -> 1, nur per Zeiger) und Spinner/Fortschritt (statisch bei reduzierter Bewegung) |
| Prüfung | axe auf `/admin/settings`, `/admin/data`, `/admin`, `/admin/media/<id>`, `/404`, `/500` in 3 Farbwelten × Hell/Dunkel × 375/768/1280; Tastaturdurchlauf: Passkey hinzufügen/entfernen, Passwort ändern, Codes neu, Theme wechseln, Export starten, Import durchspielen inkl. Abbruch, Statistik-Tabelle öffnen; 200 % Zoom |

## 9. Responsive-Übersicht

| | 375 | 768 | 1440 |
|---|---|---|---|
| Einstellungen | eine Spalte, Aktionen gestapelt | `--container-text` | `--container-text` neben Sidebar |
| ThemePicker | Karten untereinander | 3 Spalten | 3 Spalten |
| Daten | eine Spalte, Buttons volle Breite | Buttons nebeneinander | wie 768 |
| Backups | Karten | Tabelle | Tabelle |
| Statistik | Kennzahlen gestapelt, 30 Balken volle Breite | Kennzahlen zweispaltig | wie 768 |
| Re-Auth-Dialog | Breite 100 % minus `--gutter` | `--container-narrow` | `--container-narrow` |
| 404/500 | oben `--space-7`, Aktionen gestapelt | oben `--space-8`, nebeneinander | oben `--space-9` |

Kein horizontales Scrollen bei 320 px und 200 % Zoom; Safe-Area wie M0.

## 10. Offene Designfragen (nicht blockierend, Annahme gilt)

1. **"Jetzt sichern"** braucht eine Route (z. B. `POST /api/backup/run`, Admin + CSRF), die der Plan (Schritt 8, E8/E9) nicht enthält. Annahme: Route kommt; ohne sie bleibt `canRunNow=false` und die Schaltfläche entfällt, alles andere unverändert. Ebenso braucht die **Liste** mehr als `status.json` (letzter Lauf): Annahme `GET /api/backup/status` liefert `items[]` mit Zeit und Größe (ohne Dateinamen); sonst zeigt die Liste nur den letzten Lauf.
2. **Passwort einrichten** für ein reines Passkey-Konto ist nicht Teil von M3 (nur Text `account.passwordNone`).
3. **Export-Fortschritt** im Browser-Fenster selbst (statt Download-Anzeige) bräuchte die File System Access API; nicht empfohlen.
4. **Prüfbericht** liest das Manifest im Browser (TAR-Kopf + JSON, höchstens 16 MB) und ist rein informativ; die verbindliche Prüfung bleibt im Server.
