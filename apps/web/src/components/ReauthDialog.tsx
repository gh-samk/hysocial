import { useEffect, useRef, useState } from "react";
import type { Key } from "@hysocial/i18n";
import type { DialogResult } from "../lib/reauth.ts";
import { Field, Icon, Notice, Spinner, type T } from "./ui.tsx";

type Props = {
  t: T;
  open: boolean;
  title: string;
  body: string;
  confirmLabel?: string;
  /** danger: Bestätigen als Umriss-Danger, kein Primär (zerstörerische Aktion). */
  tone?: "default" | "danger";
  /** Das Konto hat ein Passwort: Feld zeigen. Sonst nur Bestätigen (confirmFirst) oder "bitte neu anmelden". */
  hasPassword: boolean;
  /** Aktion mit Bestätigung vorab (Entfernen): ohne Passwort reicht ein Klick, bis die API `reauth` meldet. */
  confirmFirst?: boolean;
  locale: string;
  /** Führt die Aktion mit dem Passwort aus (leer = ohne); der Aufrufer wertet über lib/reauth.ts aus. */
  onSubmit: (password: string) => Promise<DialogResult>;
  onClose: () => void;
};

type Phase = "idle" | "busy" | "wrong" | "empty" | "rateLimited" | "network" | "expired";

/** Natives modales <dialog>: Fokusfalle, Escape, inert und Fokus zurück an den Auslöser (nativ). */
export default function ReauthDialog({
  t,
  open,
  title,
  body,
  confirmLabel,
  tone = "default",
  hasPassword,
  confirmFirst,
  locale,
  onSubmit,
  onClose,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [minutes, setMinutes] = useState(1);
  const [byKeyboard, setByKeyboard] = useState(false);
  const busy = phase === "busy";

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setPassword("");
      setPhase("idle");
      d.showModal();
      d.querySelector<HTMLElement>("input")?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);

  const expired = phase === "expired" || (!hasPassword && !confirmFirst);
  const fieldError: Key | undefined =
    phase === "wrong" ? "reauth.wrong" : phase === "empty" ? "errors.required" : undefined;

  async function submit(e?: React.SyntheticEvent) {
    e?.preventDefault();
    if (busy || phase === "rateLimited") return;
    if (hasPassword && !password) {
      setPhase("empty");
      return void ref.current?.querySelector<HTMLElement>("input")?.focus();
    }
    setPhase("busy");
    const result = await onSubmit(password);
    setPassword(""); // nie länger als nötig im Speicher
    if (result.ok) return setPhase("idle");
    setPhase(result.reason === "rateLimited" ? "rateLimited" : result.reason);
    if (result.reason === "rateLimited") setMinutes(result.minutes ?? 1);
    if (result.reason === "wrong")
      queueMicrotask(() => ref.current?.querySelector<HTMLElement>("input")?.focus());
  }

  const confirmClass = `btn ${tone === "danger" ? "btn-danger-outline" : "btn-primary"}`;
  const loginHref = `/login?lang=${locale}&next=${encodeURIComponent(
    typeof location === "undefined" ? "" : location.pathname,
  )}`;

  return (
    <dialog
      ref={ref}
      className={`dialog${byKeyboard ? " no-motion" : ""}`}
      aria-labelledby="reauth-title"
      aria-describedby="reauth-body"
      onKeyDown={() => setByKeyboard(true)}
      onPointerDown={() => setByKeyboard(false)}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form className="dialog-body" onSubmit={submit} noValidate>
        <div className="picker-head">
          <h2 id="reauth-title">{expired ? t("reauth.expiredTitle") : title}</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label={t("reauth.closeAria")}
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </div>
        <p id="reauth-body" className="reauth-text">
          {expired ? t("reauth.expiredBody") : body}
        </p>
        {hasPassword && !expired && (
          <Field
            t={t}
            id="reauth-password"
            type="password"
            label={t("reauth.password")}
            autoComplete="current-password"
            value={password}
            readOnly={busy}
            error={fieldError}
            onChange={(v) => {
              setPassword(v);
              if (phase === "empty" || phase === "wrong") setPhase("idle");
            }}
          />
        )}
        {phase === "rateLimited" && (
          <Notice kind="danger">
            {minutes === 1 ? t("errors.rateLimitedOne") : t("errors.rateLimited", { minutes })}
          </Notice>
        )}
        {phase === "network" && <Notice kind="danger">{t("errors.network")}</Notice>}
        <div className="dialog-actions reauth-actions">
          {expired ? (
            <a className="btn btn-primary" href={loginHref}>
              {t("reauth.signInAgain")}
            </a>
          ) : (
            <button
              type="submit"
              className={confirmClass}
              aria-busy={busy || undefined}
              aria-disabled={(hasPassword && !password) || phase === "rateLimited" || undefined}
            >
              {busy && <Spinner />}
              {busy ? t("reauth.confirming") : (confirmLabel ?? t("reauth.confirm"))}
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => !busy && onClose()}>
            {t("reauth.cancel")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
