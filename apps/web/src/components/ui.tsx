import { useState, type ReactNode } from "react";
import type { Key } from "@hysocial/i18n";
import { summaryEntries } from "../lib/useForm.ts";

export type T = (key: Key, params?: Record<string, string | number>) => string;

const ICONS = {
  danger:
    "M12 8v5m0 3.5h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  warning:
    "M12 9v4m0 3.5h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  success: "M5 12.5 10 17.5 19 7",
  info: "M12 11v5m0-8.5h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z",
};

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg
      className="icon"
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
  kind: "danger" | "success" | "warning";
  children: ReactNode;
  id?: string;
}) {
  return (
    <div
      id={id}
      className={`notice notice-${kind}`}
      role={kind === "success" ? "status" : kind === "danger" ? "alert" : undefined}
    >
      <Icon name={kind} />
      <div>{children}</div>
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
