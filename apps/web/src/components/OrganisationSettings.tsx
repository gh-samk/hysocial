import { useEffect, useState } from "react";
import { createT, type Key, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatDate } from "../lib/format.ts";
import { classify, messageFor } from "../lib/outcome.ts";
import { reauthHeaders } from "../lib/ops.ts";
import {
  FIELD_RULES,
  formOf,
  invalidKey,
  mandateWording,
  needsReauth,
  REQUIRED,
  type OrganisationView,
  type TextField,
} from "../lib/organisation.ts";
import { reauthStep } from "../lib/reauth.ts";
import { useForm } from "../lib/useForm.ts";
import { Button, ErrorSummary, Field, Notice, type T } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  /** Das Konto hat ein Passwort (sonst verlangt die API eine frische Anmeldung statt des Passworts). */
  hasPassword: boolean;
  initial: OrganisationView;
};

type Result = { kind: "success" | "danger"; text: string; expired?: boolean };

/**
 * Organisationsdaten (der gemeinsame Datensatz mit saas-instant). Nur die Inhaberin bzw. der Inhaber erreicht diese Seite.
 * Der Zahlungsbereich erscheint nur, wenn saas-instant als Betreiber Gläubigerdaten geliefert hat; die IBAN steht nur im
 * Eingabefeld, solange sie getippt wird, und kommt nie vom Server zurück (nur ihre Maske).
 */
export default function OrganisationSettings({ locale, csrf, hasPassword, initial }: Props) {
  const t: T = createT(locale);
  const [o, setO] = useState(initial);
  const country = t("organisation.countryDefault");
  const f = useForm<TextField>(formOf(initial, country), FIELD_RULES);
  const [iban, setIban] = useState("");
  const [consent, setConsent] = useState(false);
  const [password, setPassword] = useState("");
  const [pwError, setPwError] = useState<Key | undefined>();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const v = f.values;

  const reauth = needsReauth(o, v.contactEmail, iban);
  const newIban = o.operator && iban.trim() !== "";
  const debit = o.directDebit && v.paymentMethod === "direct_debit";
  const holder = v.accountHolder || v.name;
  const dirty = JSON.stringify(v) !== JSON.stringify(formOf(o, country)) || iban !== "";

  // Ungespeicherte Eingaben nicht beim Verlassen verlieren
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);

  const text = (
    name: TextField,
    label: Key,
    extra: { help?: string; type?: "email"; autoComplete?: string } = {},
  ) => (
    <Field
      t={t}
      {...f.bind(name)}
      id={`org-${name}`}
      label={t(label)}
      required={name in FIELD_RULES && name !== "deputyEmail"}
      {...extra}
    />
  );
  const email = { type: "email" as const, autoComplete: "email" };

  async function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    if (busy) return;
    setResult(null);
    if (!f.validate([...REQUIRED])) {
      const first = REQUIRED.find((n) => FIELD_RULES[n](v[n], v));
      return void document.getElementById(`org-${first}`)?.focus();
    }
    if (newIban && debit && !consent)
      return setResult({ kind: "danger", text: t("organisation.consent_required") });
    if (reauth && hasPassword && !password) {
      setPwError("errors.required");
      return void document.getElementById("org-password")?.focus();
    }
    setBusy(true);
    const pw = password;
    setPassword(""); // nie länger als nötig im Speicher
    const r = await post<OrganisationView>(
      "/api/settings/organisation",
      {
        ...v,
        // Ohne neue IBAN gehören beide zum gespeicherten Mandat: unverändert zurückschicken
        accountHolder: newIban ? v.accountHolder : o.accountHolder,
        bic: newIban ? v.bic : o.bic,
        iban: iban.trim(),
        mandateConsent: consent,
        revision: o.revision,
      },
      csrf,
      "PUT",
      { headers: reauthHeaders(pw) },
    );
    setBusy(false);
    if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
    if (r.status === 200) {
      // Eine neue Kontaktadresse gilt in saas-instant erst nach Bestätigung per E-Mail
      const pending =
        o.connected && o.contactEmail !== "" && r.data.contactEmail !== o.contactEmail;
      setO(r.data);
      f.setValues(formOf(r.data, country));
      setIban("");
      setConsent(false);
      return setResult({
        kind: "success",
        text: t(pending ? "organisation.pendingEmail" : "organisation.saved"),
      });
    }
    if (r.status === 409) {
      // Inzwischen geändert (z. B. durch saas-instant): neu laden, nichts überschreiben
      const fresh = await post<OrganisationView>(
        "/api/settings/organisation",
        undefined,
        csrf,
        "GET",
      );
      if (fresh.status === 200) {
        setO(fresh.data);
        f.setValues(formOf(fresh.data, country));
        setIban("");
        setConsent(false);
      }
      return setResult({ kind: "danger", text: t("organisation.conflict") });
    }
    const step = reauthStep(r, pw);
    if (step.kind === "wrong") return setPwError("reauth.wrong");
    if (step.kind === "need")
      return setResult({ kind: "danger", text: t("reauth.expiredBody"), expired: true });
    if (r.status === 400) return setResult({ kind: "danger", text: t(invalidKey(r)) });
    setResult({
      kind: "danger",
      text: ["limited", "busy", "network", "csrf"].includes(classify(r))
        ? messageFor(t, r)
        : t("errors.server"),
    });
  }

  const labels: Record<string, string> = {
    name: t("organisation.name"),
    street: t("organisation.street"),
    postalCode: t("organisation.postalCode"),
    city: t("organisation.city"),
    country: t("organisation.country"),
    billingEmail: t("organisation.billingEmail"),
    contactEmail: t("organisation.personEmail"),
  };

  return (
    <form className="stack4" onSubmit={submit} noValidate aria-busy={busy || undefined}>
      <p className="help">{t("organisation.intro")}</p>
      {o.otherApps.length > 0 && <Notice kind="info">{t("organisation.allApps")}</Notice>}
      <ErrorSummary t={t} errors={f.summary} labels={labels} />

      <section className="panel stack4" aria-labelledby="org-h-org">
        <h2 className="panel-h" id="org-h-org">
          {t("organisation.name")}
        </h2>
        {text("name", "organisation.name", { autoComplete: "organization" })}
        <div className="cols2">
          {text("legalForm", "organisation.legalForm")}
          {text("website", "organisation.website", { autoComplete: "url" })}
        </div>
        <div className="cols2">
          {text("street", "organisation.street", { autoComplete: "address-line1" })}
          {text("houseNumber", "organisation.houseNumber")}
          {text("postalCode", "organisation.postalCode", { autoComplete: "postal-code" })}
          {text("city", "organisation.city", { autoComplete: "address-level2" })}
          {text("country", "organisation.country", { autoComplete: "country-name" })}
          {text("vatId", "organisation.vatId", { help: t("organisation.vatIdHelp") })}
        </div>
      </section>

      <section className="panel stack4" aria-labelledby="org-h-billing">
        <h2 className="panel-h" id="org-h-billing">
          {t("organisation.billingTitle")}
        </h2>
        {text("billingEmail", "organisation.billingEmail", {
          ...email,
          help: t("organisation.billingEmailHelp"),
        })}
        {text("billingName", "organisation.billingName", {
          help: t("organisation.billingNameHelp"),
        })}
        <div className="cols2">
          {text("billingStreet", "organisation.street")}
          {text("billingHouseNumber", "organisation.houseNumber")}
          {text("billingPostalCode", "organisation.postalCode")}
          {text("billingCity", "organisation.city")}
          {text("billingCountry", "organisation.country")}
        </div>
      </section>

      <section className="panel stack4" aria-labelledby="org-h-contact">
        <h2 className="panel-h" id="org-h-contact">
          {t("organisation.contactTitle")}
        </h2>
        <div className="cols2">
          {text("contactName", "organisation.personName", { autoComplete: "name" })}
          {text("contactRole", "organisation.personRole")}
          {text("contactEmail", "organisation.personEmail", {
            ...email,
            help: t(
              o.connected ? "organisation.emailHelpConnected" : "organisation.contactEmailHelp",
            ),
          })}
          {text("contactPhone", "organisation.personPhone", { autoComplete: "tel" })}
        </div>
      </section>

      <section className="panel stack4" aria-labelledby="org-h-deputy">
        <h2 className="panel-h" id="org-h-deputy">
          {t("organisation.deputyTitle")}
        </h2>
        <div className="cols2">
          {text("deputyName", "organisation.personName")}
          {text("deputyRole", "organisation.personRole")}
          {text("deputyEmail", "organisation.personEmail", email)}
          {text("deputyPhone", "organisation.personPhone")}
        </div>
      </section>

      {o.operator && (
        <section className="panel stack4" aria-labelledby="org-h-pay">
          <h2 className="panel-h" id="org-h-pay">
            {t("organisation.paymentTitle")}
          </h2>
          <div className="field">
            <label htmlFor="paymentMethod">{t("organisation.paymentMethod")}</label>
            <select
              id="paymentMethod"
              value={v.paymentMethod}
              disabled={busy}
              onChange={(e) => f.bind("paymentMethod").onChange(e.target.value)}
            >
              <option value="">{t("organisation.payNone")}</option>
              <option value="bank_transfer">{t("organisation.payTransfer")}</option>
              {(o.directDebit || v.paymentMethod === "direct_debit") && (
                <option value="direct_debit">{t("organisation.payDebit")}</option>
              )}
            </select>
          </div>
          {v.paymentMethod === "direct_debit" && (
            <>
              {o.ibanMasked && (
                <Notice kind="info">
                  <p>{t("organisation.ibanOnFile", { last4: o.ibanMasked.slice(-4) })}</p>
                  {o.mandateGrantedAt && (
                    <p>
                      {t("organisation.mandateOn", {
                        reference: o.mandateReference,
                        date: formatDate(o.mandateGrantedAt, locale),
                      })}
                    </p>
                  )}
                  {o.mandateText && (
                    <details>
                      <summary>{t("organisation.mandateShow")}</summary>
                      <p>{o.mandateText}</p>
                      {o.mandateIp && <p>{t("organisation.mandateIp", { ip: o.mandateIp })}</p>}
                    </details>
                  )}
                </Notice>
              )}
              <Field
                t={t}
                id="org-iban"
                label={t(o.ibanMasked ? "organisation.ibanNew" : "organisation.iban")}
                help={t("organisation.ibanHelp")}
                value={iban}
                autoComplete="off"
                onChange={(x) => {
                  setIban(x);
                  setConsent(false);
                }}
              />
              <div className="cols2">
                <Field
                  t={t}
                  id="org-bic"
                  label={t("organisation.bic")}
                  value={v.bic}
                  readOnly={!newIban}
                  autoComplete="off"
                  onChange={f.bind("bic").onChange}
                />
                <Field
                  t={t}
                  id="org-holder"
                  label={t("organisation.accountHolder")}
                  help={t("organisation.accountHolderHelp")}
                  value={v.accountHolder}
                  readOnly={!newIban}
                  autoComplete="off"
                  onChange={f.bind("accountHolder").onChange}
                />
              </div>
              {debit && newIban && o.creditor && (
                <div className="stack4">
                  <h3 className="panel-h">{t("organisation.mandateTitle")}</h3>
                  <p>
                    {mandateWording(
                      o.creditor.mandateText,
                      holder,
                      v.name,
                      t("organisation.mandateRefLater"),
                    )}
                  </p>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => setConsent(e.target.checked)}
                    />
                    <span>{t("organisation.mandateConsent")}</span>
                  </label>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {reauth && hasPassword && (
        <Field
          t={t}
          id="org-password"
          type="password"
          label={t("organisation.password")}
          help={t("organisation.passwordHelp")}
          autoComplete="current-password"
          required
          value={password}
          readOnly={busy}
          error={pwError}
          onChange={(x) => {
            setPassword(x);
            setPwError(undefined);
          }}
        />
      )}

      <div className="save-bar" aria-live="polite">
        {result && (
          <Notice kind={result.kind}>
            <p>{result.text}</p>
            {result.expired && (
              <a
                href={`/login?lang=${locale}&next=${encodeURIComponent("/admin/settings?tab=organisation")}`}
              >
                {t("reauth.signInAgain")}
              </a>
            )}
          </Notice>
        )}
      </div>
      <div className="actions">
        <Button
          type="submit"
          busy={busy}
          busyLabel={t("organisation.saving")}
          aria-disabled={(newIban && debit && !consent) || undefined}
        >
          {t("organisation.save")}
        </Button>
      </div>
    </form>
  );
}
