import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Key } from "@hysocial/i18n";
import { charsLeftAnnounce, type EditError } from "../lib/media.ts";
import { summaryEntries } from "../lib/useForm.ts";

export type T = (key: Key, params?: Record<string, string | number>) => string;

const ICONS = {
  danger:
    "M12 8v5m0 3.5h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  warning:
    "M12 9v4m0 3.5h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  success: "M5 12.5 10 17.5 19 7",
  info: "M12 11v5m0-8.5h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z",
  up: "M12 19V5m0 0-6 6m6-6 6 6",
  down: "M12 5v14m0 0-6-6m6 6 6-6",
  close: "M6 6l12 12M18 6 6 18",
  add: "M12 5v14M5 12h14",
  search: "m21 21-4.3-4.3M10.5 18a7.5 7.5 0 1 1 0-15 7.5 7.5 0 0 1 0 15Z",
  rss: "M5 5a14 14 0 0 1 14 14M5 11a8 8 0 0 1 8 8M5.5 19h.01",
  minus: "M5 12h14",
  image: "M4 5h16v14H4Zm0 11 5-5 4 4 3-3 4 4M9 9.5h.01",
  video: "M3 6h12v12H3Zm12 4 6-3v10l-6-3",
  reel: "M7 3h10v18H7Zm3.5 6 4 3-4 3Z",
  podcast: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Zm-6 8a6 6 0 0 0 12 0m-6 6v4",
  share: "M12 15V3m0 0L8 7m4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7",
};

export function Icon({ name, size = 20 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Hinweis-Block: Fehler role=alert, Erfolg/Info role=status; Farbe nie allein (Icon + Text). */
export function Notice({
  kind,
  children,
  id,
}: {
  kind: "danger" | "success" | "warning" | "info";
  children: ReactNode;
  id?: string;
}) {
  return (
    <div
      id={id}
      className={kind === "info" ? "notice" : `notice notice-${kind}`}
      role={kind === "danger" ? "alert" : kind === "warning" ? undefined : "status"}
    >
      <Icon name={kind} />
      <div>{children}</div>
    </div>
  );
}

/** Meldung, die beim Erscheinen den Fokus bekommt (Ergebnis einer Aktion, Spezifikation 8). */
export function Say({
  kind,
  children,
}: {
  kind: "danger" | "success" | "warning" | "info";
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div ref={ref} tabIndex={-1} className="say">
      <Notice kind={kind}>{children}</Notice>
    </div>
  );
}

export function Spinner() {
  return (
    <>
      <span className="spinner" aria-hidden="true" />
      <span className="dots" aria-hidden="true">
        …
      </span>
    </>
  );
}

type ButtonProps = {
  kind?: "primary" | "secondary";
  busy?: boolean;
  busyLabel?: string;
  block?: boolean;
  children: ReactNode;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className">;

/** Bei busy: gleiche Breite, Text wechselt, Klick gesperrt (aria-busy statt disabled, Fokus bleibt). */
export function Button({
  kind = "primary",
  busy,
  busyLabel,
  block,
  children,
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      className={`btn btn-${kind}${block ? " btn-block" : ""}`}
      aria-busy={busy || undefined}
      onClick={(e) => (busy ? e.preventDefault() : onClick?.(e))}
    >
      {busy && <Spinner />}
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}

type FieldProps = {
  t: T;
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  error?: Key;
  help?: string;
  type?: "text" | "email" | "password";
  autoComplete?: string;
  required?: boolean;
  readOnly?: boolean;
  inputMode?: "text" | "email";
  code?: boolean;
};

export function Field({
  t,
  id,
  label,
  value,
  onChange,
  onBlur,
  error,
  help,
  type = "text",
  autoComplete,
  required,
  readOnly,
  inputMode,
  code,
}: FieldProps) {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";
  const describedBy =
    [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required && <span className="req"> ({t("app.required")})</span>}
      </label>
      <div className={isPassword ? "input-row" : undefined}>
        <input
          id={id}
          name={id}
          type={isPassword && shown ? "text" : type}
          value={value}
          readOnly={readOnly}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          autoComplete={autoComplete}
          inputMode={inputMode}
          {...(code ? { autoCapitalize: "characters", autoCorrect: "off", spellCheck: false } : {})}
          className={code ? "mono" : undefined}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
        />
        {isPassword && (
          <button
            type="button"
            className="icon-btn"
            aria-pressed={shown}
            aria-label={`${shown ? t("app.hidePassword") : t("app.showPassword")}: ${label}`}
            onClick={() => setShown(!shown)}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {shown && <path d="M4 4l16 16" />}
            </svg>
          </button>
        )}
      </div>
      {help && (
        <p id={`${id}-help`} className="help">
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="field-error" aria-live="polite">
          <Icon name="danger" />
          <span>{t(error)}</span>
        </p>
      )}
    </div>
  );
}

/** Fehlerzusammenfassung ab zwei Fehlern, mit Ankerlinks auf die Felder. */
export function ErrorSummary({
  t,
  errors,
  labels,
}: {
  t: T;
  errors: Record<string, Key | undefined>;
  labels: Record<string, string>;
}) {
  const list = summaryEntries(errors, labels);
  if (!list.length) return null;
  return (
    <Notice kind="danger">
      <p>{t("errors.summary", { count: list.length })}</p>
      <ul>
        {list.map(([id, label, key]) => (
          <li key={id}>
            <a href={`#${id}`}>{`${label}: ${t(key)}`}</a>
          </li>
        ))}
      </ul>
    </Notice>
  );
}

/** Fehlertext unter einem Feld (id-error, passend zu aria-describedby). */
export function FieldError({ id, text }: { id: string; text: string | null }) {
  if (!text) return null;
  return (
    <p id={`${id}-error`} className="field-error" aria-live="polite">
      <Icon name="danger" />
      <span>{text}</span>
    </p>
  );
}

type TextFieldProps = {
  t: T;
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  error?: EditError;
  /** Hilfetext (enthält die Grenze); der Zähler "Noch n Zeichen" kommt ab 80 % dazu. */
  help: string;
  max: number;
  /** Mehrzeilig, wenn gesetzt. */
  rows?: number;
  required?: boolean;
  readOnly?: boolean;
};

/** Text- oder Mehrzeilenfeld mit Hilfetext, Zeichenzähler (Ansage in Zehnerschritten) und Fehler am Feld. */
export function TextField({
  t,
  id,
  label,
  value,
  onChange,
  onBlur,
  error,
  help,
  max,
  rows,
  required,
  readOnly,
}: TextFieldProps) {
  const len = value.length;
  const left = len >= max * 0.8 ? max - len : null;
  const shared = {
    id,
    name: id,
    value,
    readOnly,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": `${id}-help${error ? ` ${id}-error` : ""}`,
    onBlur,
  };
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {required && <span className="req"> ({t("app.required")})</span>}
      </label>
      {rows ? (
        <textarea {...shared} rows={rows} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input {...shared} type="text" onChange={(e) => onChange(e.target.value)} />
      )}
      <p id={`${id}-help`} className="help">
        {help}
        {left !== null && ` ${t("media.charsLeft", { count: left })}`}
      </p>
      <FieldError id={id} text={error ? t(error.key, error.params) : null} />
      <span className="visually-hidden" aria-live="polite">
        {left !== null && t("media.charsLeft", { count: charsLeftAnnounce(left) })}
      </span>
    </div>
  );
}
