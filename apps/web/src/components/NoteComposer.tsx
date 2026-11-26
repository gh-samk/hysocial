import { useEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { charsLeftAnnounce } from "../lib/media.ts";
import {
  NOTE_MAX,
  NOTE_VISIBILITIES,
  noteChars,
  validateNote,
  type NoteData,
  type NoteVisibility,
} from "../lib/notes.ts";
import { Sheet } from "./Sheet.tsx";
import { Button, FieldError, Icon, Notice } from "./ui.tsx";

/** Warnfarbe ab 180 von 200 Zeichen (m5-spec 0.9). */
const WARN_FROM = 20;
const VIS_ICON = { public: "world", unlisted: "link", private: "lock" } as const;

/** Editor für Gedanken als Sheet: neu (ohne `note`) oder bearbeiten. onSaved bekommt die Antwort der API. */
export default function NoteComposer({
  locale,
  csrf,
  note,
  onSaved,
  onClose,
}: {
  locale: Locale;
  csrf: string;
  note?: NoteData;
  onSaved: (saved: NoteData) => void;
  onClose: () => void;
}) {
  const t = createT(locale);
  const [text, setText] = useState(note?.body ?? "");
  const [visibility, setVisibility] = useState<NoteVisibility>(note?.visibility ?? "public");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);

  const chars = noteChars(text);
  const left = NOTE_MAX - chars;
  const invalid = validateNote(text);
  const dirty = text.trim() !== (note?.body ?? "") || visibility !== (note?.visibility ?? "public");
  // Sichtbare Fehler erst, wenn das Limit verletzt ist; "leer" zeigt nur der deaktivierte Knopf.
  const shown = invalid && invalid.key !== "composer.empty" ? t(invalid.key, invalid.params) : null;
  // Über dem Limit meldet das Fehlerfeld selbst (aria-live); hier nur der Weg dorthin.
  const said =
    left >= 0 && left <= WARN_FROM
      ? t("composer.remaining", { remaining: charsLeftAnnounce(left) })
      : "";

  // Das <dialog> öffnet erst im Effekt von Sheet; der Fokus folgt danach.
  useEffect(() => {
    const id = setTimeout(() => (asking ? keep.current : area.current)?.focus(), 0);
    return () => clearTimeout(id);
  }, [asking]);

  /** Mit ungespeichertem Text fragt das erste Schließen nach; Escape in der Rückfrage geht zurück zum Schreiben. */
  const guard = () => {
    if (asking) return (setAsking(false), true);
    return dirty && !busy ? (setAsking(true), true) : false;
  };

  async function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    if (busy || invalid) return;
    setBusy(true);
    setFailed(false);
    const r = await post<NoteData>(
      note ? `/api/notes/${note.id}` : "/api/notes",
      { body: text.trim(), visibility },
      csrf,
      note ? "PATCH" : "POST",
    );
    setBusy(false);
    if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
    if (r.status !== 200 && r.status !== 201) return setFailed(true);
    onSaved(r.data);
    root.current?.closest("dialog")?.close(); // gibt den Fokus an den Auslöser zurück
  }

  return (
    <Sheet
      locale={locale}
      title={t(note ? "composer.editTitle" : "composer.title")}
      onClose={onClose}
      guard={guard}
    >
      <div ref={root}>
        {asking ? (
          <div className="composer-ask">
            <h3>{t("composer.discardTitle")}</h3>
            <p>{t("composer.discardBody")}</p>
            <div className="actions">
              <button
                type="button"
                ref={keep}
                className="btn btn-primary"
                onClick={() => setAsking(false)}
              >
                {t("composer.discardKeep")}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => root.current?.closest("dialog")?.close()}
              >
                {t("composer.discardConfirm")}
              </button>
            </div>
          </div>
        ) : (
          <form className="composer stack4" onSubmit={submit} noValidate>
            <div className="field">
              <label htmlFor="note-text">{t("composer.fieldLabel")}</label>
              <textarea
                id="note-text"
                ref={area}
                rows={5}
                maxLength={2000}
                enterKeyHint="enter"
                placeholder={t("composer.placeholder")}
                value={text}
                readOnly={busy}
                aria-invalid={shown ? true : undefined}
                aria-describedby={`note-count${shown ? " note-text-error" : ""}`}
                onChange={(e) => setText(e.target.value)}
              />
              <p
                id="note-count"
                className={`mcount${left < 0 ? " bad" : left <= WARN_FROM ? " warn" : ""}`}
              >
                <span className="visually-hidden">
                  {t("composer.counterAria", { count: chars, max: NOTE_MAX })}
                </span>
                <span aria-hidden="true">
                  {chars} / {NOTE_MAX}
                </span>
              </p>
              <FieldError id="note-text" text={shown} />
              <span className="visually-hidden" aria-live="polite">
                {said}
              </span>
            </div>
            <div className="field">
              <span className="lbl-t" id="note-vis">
                {t("composer.visibilityLegend")}
              </span>
              <div className="segment" role="group" aria-labelledby="note-vis">
                {NOTE_VISIBILITIES.map((v) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={visibility === v}
                    disabled={busy}
                    onClick={() => setVisibility(v)}
                  >
                    <Icon name={VIS_ICON[v]} size={24} />
                    {t(`visibility.${v}`)}
                  </button>
                ))}
              </div>
            </div>
            {failed && (
              <Notice kind="danger">
                <p>{t("composer.error")}</p>
              </Notice>
            )}
            <div className="actions">
              <Button
                type="submit"
                busy={busy}
                busyLabel={t("composer.publishing")}
                disabled={!!invalid}
              >
                {t(note ? "composer.save" : "composer.publish")}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Sheet>
  );
}
