import type { Key } from "@hysocial/i18n";
import { passwordPair, passwordStrength, type Strength } from "../lib/password.ts";
import { Icon, PasswordInput, type T } from "./ui.tsx";

const LEVEL: Record<
  Exclude<Strength, 0>,
  { key: Key; icon: "circleX" | "warning" | "circleCheck" | "shieldCheck" }
> = {
  1: { key: "pw.tooShort", icon: "circleX" },
  2: { key: "pw.weak", icon: "warning" },
  3: { key: "pw.okay", icon: "circleCheck" },
  4: { key: "pw.strong", icon: "shieldCheck" },
};

/**
 * "Neues Passwort" mit Stärke-Anzeige und "Neues Passwort wiederholen" mit Live-Abgleich; ein Baustein für Einrichtung,
 * Passwort-Reset und Konto-Einstellungen. Die Stärke ist nur ein Hinweis (4 Stufen mit Text und Symbol, aria-live),
 * die einzige Regel ist die Mindestlänge. Wer speichert, sperrt den Knopf mit `passwordPair(value, confirm).ok`.
 * Ab 768 stehen beide Felder nebeneinander, mit `stacked` (Anmeldekarten) untereinander.
 */
export default function PasswordPair({
  t,
  id,
  value,
  confirm,
  onChange,
  newLabel,
  confirmLabel,
  help,
  stacked,
}: {
  t: T;
  /** Präfix der Feld-Kennungen, damit mehrere Paare auf einer Seite möglich sind. */
  id: string;
  value: string;
  confirm: string;
  onChange: (field: "password" | "confirm", value: string) => void;
  newLabel: string;
  confirmLabel: string;
  help: string;
  stacked?: boolean;
}) {
  const level = passwordStrength(value);
  const { match } = passwordPair(value, confirm);
  const shown = level === 0 ? null : LEVEL[level];
  return (
    <div className={stacked ? "pwpair stacked" : "pwpair"}>
      <div className="field">
        <label htmlFor={`${id}-new`}>{newLabel}</label>
        <PasswordInput
          t={t}
          id={`${id}-new`}
          label={newLabel}
          value={value}
          onChange={(v) => onChange("password", v)}
          describedBy={`${id}-strength ${id}-help`}
          autoComplete="new-password"
          required
        />
        <div
          id={`${id}-strength`}
          className="pwmeter"
          role="status"
          aria-live="polite"
          data-l={level}
        >
          <span className="pwbars" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="pwtxt">
            {shown && (
              <>
                <Icon name={shown.icon} size={16} />
                {t("pw.strengthLabel", { level: t(shown.key) })}
              </>
            )}
          </span>
        </div>
        <p id={`${id}-help`} className="help">
          {help} {t("pw.hint")}
        </p>
      </div>
      <div className="field">
        <label htmlFor={`${id}-confirm`}>{confirmLabel}</label>
        <PasswordInput
          t={t}
          id={`${id}-confirm`}
          label={confirmLabel}
          value={confirm}
          onChange={(v) => onChange("confirm", v)}
          describedBy={`${id}-match`}
          invalid={match === false}
          autoComplete="new-password"
          required
        />
        <p
          id={`${id}-match`}
          className={match === null ? "pwmatch" : match ? "pwmatch ok" : "pwmatch bad"}
          role="status"
          aria-live="polite"
        >
          {match !== null && (
            <>
              <Icon name={match ? "circleCheck" : "warning"} size={16} />
              {t(match ? "pw.match" : "pw.mismatch")}
            </>
          )}
        </p>
      </div>
    </div>
  );
}
