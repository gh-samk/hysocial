import { useId, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { Icon, Notice } from "./ui.tsx";

type Props = {
  locale: Locale;
  label: string;
  value: string;
  copyLabel: string;
  /** Wenn der Buttontext allein mehrdeutig ist (mehrere Felder auf einer Seite). */
  copyAria?: string;
  /** Einbettungscode: mehrzeilig, Button darunter. */
  multiline?: boolean;
  describedBy?: string;
};

/** Schreibgeschütztes Feld mit Kopieren-Button; Klick ins Feld markiert alles, damit Handkopieren immer geht. */
export default function CopyField({
  locale,
  label,
  value,
  copyLabel,
  copyAria,
  multiline,
  describedBy,
}: Props) {
  const t = createT(locale);
  const id = useId();
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const [state, setState] = useState<"ok" | "fail" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setState("ok");
    } catch {
      field.current?.select();
      setState("fail");
    }
  }
  const common = {
    id,
    ref: field,
    readOnly: true,
    value,
    "aria-describedby": describedBy,
    onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      e.currentTarget.select(),
    onClick: (e: React.MouseEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      e.currentTarget.select(),
  };
  return (
    <div className={`field copy-field${multiline ? " copy-field-multi" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <div className="copy-field-row">
        {multiline ? <textarea {...common} rows={4} /> : <input {...common} type="text" />}
        <button type="button" className="btn btn-secondary" aria-label={copyAria} onClick={copy}>
          {copyLabel}
        </button>
      </div>
      <p className="help copy-status" aria-live="polite">
        {state === "ok" && (
          <>
            <Icon name="success" size={16} />
            {t("share.copied")}
          </>
        )}
      </p>
      {state === "fail" && <Notice kind="danger">{t("share.copyFailed")}</Notice>}
    </div>
  );
}
