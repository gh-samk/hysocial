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
  // Tabler Icons (MIT, outline), unverändert; Pfade mehrerer Striche sind aneinandergehängt.
  home: "M5 12l-2 0l9 -9l9 9l-2 0M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6",
  play: "M7 4v16l13 -8z",
  note: "M3 20l1.3 -3.9c-2.324 -3.437 -1.426 -7.872 2.1 -10.374c3.526 -2.501 8.59 -2.296 11.845 .48c3.255 2.777 3.695 7.266 1.029 10.501c-2.666 3.235 -7.615 4.215 -11.574 2.293l-4.7 1",
  menu: "M4 6l16 0M4 12l16 0M4 18l16 0",
  grid: "M4 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM14 4m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM4 14m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1zM14 14m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z",
  image:
    "M15 8h.01M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-12M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3",
  reel: "M4 4m0 2a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2zM8 4l0 16M16 4l0 16M4 8l4 0M4 16l4 0M4 12l16 0M16 8l4 0M16 16l4 0",
  video:
    "M15 10l4.553 -2.276a1 1 0 0 1 1.447 .894v6.764a1 1 0 0 1 -1.447 .894l-4.553 -2.276v-4zM3 6m0 2a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2z",
  podcast:
    "M9 2m0 3a3 3 0 0 1 3 -3h0a3 3 0 0 1 3 3v5a3 3 0 0 1 -3 3h0a3 3 0 0 1 -3 -3zM5 10a7 7 0 0 0 14 0M8 21l8 0M12 17l0 4",
  headphones:
    "M4 13m0 2a2 2 0 0 1 2 -2h1a2 2 0 0 1 2 2v3a2 2 0 0 1 -2 2h-1a2 2 0 0 1 -2 -2zM15 13m0 2a2 2 0 0 1 2 -2h1a2 2 0 0 1 2 2v3a2 2 0 0 1 -2 2h-1a2 2 0 0 1 -2 -2zM4 15v-3a8 8 0 0 1 16 0v3",
  pause:
    "M6 5m0 1a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1zM14 5m0 1a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1z",
  stop: "M5 5m0 2a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2z",
  back15:
    "M8 20h2a1 1 0 0 0 1 -1v-1a1 1 0 0 0 -1 -1h-2v-3h3M15 18a6 6 0 1 0 0 -12h-11M5 14v6M7 9l-3 -3l3 -3",
  fwd30:
    "M5.007 16.478a6 6 0 0 1 3.993 -10.478h11M15 15.5v3a1.5 1.5 0 0 0 3 0v-3a1.5 1.5 0 0 0 -3 0zM17 9l3 -3l-3 -3M9 14h1.5a1.5 1.5 0 0 1 0 3h-.5h.5a1.5 1.5 0 0 1 0 3h-1.5",
  replay: "M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4",
  vol: "M15 8a5 5 0 0 1 0 8M17.7 5a9 9 0 0 1 0 14M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5",
  volOff:
    "M15 8a5 5 0 0 1 1.912 4.934m-1.377 2.602a5 5 0 0 1 -.535 .464M17.7 5a9 9 0 0 1 2.362 11.086m-1.676 2.299a9 9 0 0 1 -.686 .615M9.069 5.054l.431 -.554a.8 .8 0 0 1 1.5 .5v2m0 4v8a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l1.294 -1.664M3 3l18 18",
  chevronUp: "M6 15l6 -6l6 6",
  chevronDown: "M6 9l6 6l6 -6",
  arrowUp: "M12 5l0 14M18 11l-6 -6M6 11l6 -6",
  back: "M5 12l14 0M5 12l6 6M5 12l6 -6",
  share: "M13 4v4c-6.575 1.028 -9.02 6.788 -10 12c-.037 .206 5.384 -5.962 10 -6v4l8 -7l-8 -7z",
};

export function Icon({
  name,
  size = 20,
  filled,
}: {
  name: keyof typeof ICONS;
  size?: number;
  /** Gefüllte Fläche (Abspielen, Pause), sonst nur Strich. */
  filled?: boolean;
}) {
  return (
    <svg
      className={filled ? "icon icon-fill" : "icon"}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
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
              strokeWidth="2"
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
