import { useId, useState, type ReactNode } from "react";
import {
  PASSKEY_LABEL_MAX,
  canRemove,
  credentialName,
  passkeyLabelError,
  type Credential,
} from "../lib/account.ts";
import { Button, Icon, Notice, type T } from "./ui.tsx";

type Props = {
  t: T;
  locale: string;
  items: Credential[];
  state: "ready" | "loading" | "error";
  supported: boolean;
  /** Passkey wird gerade angelegt (Anfrage, Re-Auth oder Geräteabfrage). */
  adding: boolean;
  /** Fehler des letzten Anlegens (Block bleibt offen). */
  addError: string | null;
  /** Fehler des letzten Entfernens. */
  removeError: string | null;
  /** Erfolgs- oder Fehlermeldung zur letzten Aktion; bekommt den Fokus. */
  message: ReactNode;
  /** true: Anlegen gelang, der Block schließt. */
  onAdd: (label: string) => Promise<boolean>;
  onRemove: (item: Credential) => void;
  onRetry: () => void;
};

const KeyIcon = ({ lock }: { lock: boolean }) => (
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
    {lock ? (
      <path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z" />
    ) : (
      <path d="M14.5 9.5a4 4 0 1 0-3.4 3.96L11 15H9v2H7v2H4v-2.6l6.1-6.1M15.5 8h.01" />
    )}
  </svg>
);

export default function PasskeyList({
  t,
  locale,
  items,
  state,
  supported,
  adding,
  addError,
  removeError,
  message,
  onAdd,
  onRemove,
  onRetry,
}: Props) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [labelError, setLabelError] = useState<string | null>(null);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const removable = canRemove(items);

  async function create(e: React.SyntheticEvent) {
    e.preventDefault();
    const err = passkeyLabelError(label);
    setLabelError(err && t(err, { max: PASSKEY_LABEL_MAX }));
    if (err || adding) return;
    if (await onAdd(label.trim())) {
      setOpen(false);
      setLabel("");
    }
  }

  return (
    <div>
      {state === "error" ? (
        <Notice kind="danger">
          <p>{t("account.listError")}</p>
          <button type="button" className="link-btn" onClick={onRetry}>
            {t("app.retry")}
          </button>
        </Notice>
      ) : (
        <ul
          className="cred-list"
          aria-label={t("account.listLabel")}
          aria-busy={state === "loading" || undefined}
        >
          {items.map((c) => {
            const name = credentialName(c, t("account.passkeyUnnamed"), t("account.kindPassword"));
            return (
              <li key={c.id} className="cred">
                <KeyIcon lock={c.type === "password"} />
                <div className="cred-text">
                  <strong>{name}</strong>
                  <span className="cred-meta">
                    {t(c.type === "password" ? "account.kindPassword" : "account.kindPasskey")}
                    {" · "}
                    {t("account.addedOn", { date: date.format(new Date(c.createdAt)) })}
                  </span>
                  {!removable && (
                    <span id={`${uid}-last-${c.id}`} className="cred-meta">
                      {t("account.removeLast")}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-danger-outline"
                  aria-label={t("account.removeAria", { name })}
                  aria-disabled={!removable || undefined}
                  aria-describedby={removable ? undefined : `${uid}-last-${c.id}`}
                  onClick={() => removable && onRemove(c)}
                >
                  {t("account.remove")}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {state === "loading" && <p className="help">{t("account.listLoading")}</p>}
      {removeError && <Notice kind="danger">{removeError}</Notice>}
      {message}

      <button
        type="button"
        className="btn btn-secondary"
        aria-expanded={open}
        aria-controls={`${uid}-add`}
        aria-disabled={!supported || undefined}
        aria-describedby={supported ? undefined : `${uid}-unsupported`}
        onClick={() => supported && setOpen(!open)}
      >
        <Icon name="add" size={16} />
        {t("account.passkeyAdd")}
      </button>
      {!supported && (
        <p id={`${uid}-unsupported`} className="help">
          {t("errors.passkeyUnsupported")}
        </p>
      )}
      <form id={`${uid}-add`} className="cred-add" hidden={!open} onSubmit={create} noValidate>
        <div className="field">
          <label htmlFor={`${uid}-label`}>{t("account.passkeyLabelField")}</label>
          <input
            id={`${uid}-label`}
            type="text"
            value={label}
            readOnly={adding}
            autoComplete="off"
            aria-invalid={labelError ? true : undefined}
            aria-describedby={`${uid}-label-help${labelError ? ` ${uid}-label-error` : ""}`}
            onChange={(e) => {
              setLabel(e.target.value);
              setLabelError(null);
            }}
          />
          <p id={`${uid}-label-help`} className="help">
            {t("account.passkeyLabelHelp", { max: PASSKEY_LABEL_MAX })}
          </p>
          {labelError && (
            <p id={`${uid}-label-error`} className="field-error" aria-live="polite">
              <Icon name="danger" />
              <span>{labelError}</span>
            </p>
          )}
        </div>
        {addError && <Notice kind="danger">{addError}</Notice>}
        <div className="actions">
          <Button type="submit" busy={adding} busyLabel={t("account.passkeyCreating")}>
            {t("account.passkeyCreate")}
          </Button>
          <Button kind="secondary" type="button" onClick={() => !adding && setOpen(false)}>
            {t("reauth.cancel")}
          </Button>
        </div>
      </form>
    </div>
  );
}
