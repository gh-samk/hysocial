import { useId, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { MAX_TAGS, TAG_MAX, addTags } from "../lib/collections.ts";
import { FieldError, Icon } from "./ui.tsx";

type Props = {
  locale: Locale;
  value: string[];
  onChange: (tags: string[]) => void;
  /** Während des Speicherns. */
  readOnly?: boolean;
  max?: number;
};

/** Tags als Chips mit echtem Eingabefeld: Enter oder Komma übernimmt, Backspace im leeren Feld entfernt den letzten. */
export default function TagInput({ locale, value, onChange, readOnly, max = MAX_TAGS }: Props) {
  const t = createT(locale);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<"empty" | "long" | null>(null);
  const [announce, setAnnounce] = useState("");
  const full = value.length >= max;

  /** Übernimmt gültige Teile des Textes; ungültige bleiben mit Fehler im Feld stehen. */
  function commit(raw: string) {
    if (!raw.trim()) return setError(null);
    const r = addTags(value, raw, max);
    if (r.added.length) onChange(r.tags);
    setText(r.rest);
    setError(r.error);
    const said = [
      ...r.added.map((a) =>
        a.from === a.tag
          ? t("tag.added", { tag: a.tag })
          : t("tag.addedFrom", { tag: a.tag, input: a.from }),
      ),
      ...r.duplicates.map((tag) => t("tag.duplicate", { tag })),
    ];
    if (said.length) setAnnounce(said.join(" "));
  }

  function remove(tag: string) {
    onChange(value.filter((v) => v !== tag));
    setAnnounce(t("tag.removed", { tag }));
    setError(null);
    input.current?.focus();
  }

  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  return (
    <div className="field tag-field">
      <label htmlFor={id}>{t("tag.inputLabel")}</label>
      {/* Hilfetext immer sichtbar; am Limit wechselt er auf die Erklärung */}
      <p id={helpId} className="help">
        {full ? t("tag.limitReached", { max }) : t("tag.inputHelp", { max, length: TAG_MAX })}
      </p>
      <div
        className={`tag-input${error ? " tag-input-error" : ""}`}
        onClick={() => input.current?.focus()}
      >
        <ul aria-label={t("tag.listLabel")}>
          {value.map((tag) => (
            <li key={tag} className="tag-chip">
              <span>{tag}</span>
              <button
                type="button"
                aria-label={t("tag.removeAria", { tag })}
                aria-disabled={readOnly || undefined}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!readOnly) remove(tag);
                }}
              >
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
        <input
          ref={input}
          id={id}
          type="text"
          value={text}
          readOnly={readOnly || full}
          aria-disabled={full || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${helpId}${error ? ` ${errorId}` : ""}`}
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="done"
          onChange={(e) => {
            const v = e.target.value;
            // Ein Komma (auch aus "a, b, c" eingefügt) schließt die Eingabe ab
            if (v.includes(",")) commit(v);
            else {
              setText(v);
              setError(null);
            }
          }}
          onBlur={() => commit(text)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault(); // Enter ist hier nur Tag-Aktion, nie Formular-Absenden
              if (!readOnly && !full) commit(text);
            } else if (
              e.key === "Backspace" &&
              text === "" &&
              !e.repeat &&
              value.length &&
              !readOnly
            ) {
              remove(value[value.length - 1]!);
            }
          }}
        />
      </div>
      <FieldError
        id={id}
        text={
          error ? t(error === "long" ? "tag.errorLong" : "tag.errorEmpty", { max: TAG_MAX }) : null
        }
      />
      <span className="visually-hidden" aria-live="polite">
        {announce}
      </span>
    </div>
  );
}
