import { useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { classify, messageFor } from "../lib/outcome.ts";
import { rules, useForm } from "../lib/useForm.ts";
import { useHeadingFocus } from "../lib/useHeadingFocus.ts";
import { passwordPair } from "../lib/password.ts";
import PasswordPair from "./PasswordPair.tsx";
import { Button, ErrorSummary, Field, Icon, Notice } from "./ui.tsx";

type Props = { locale: Locale; token?: string };
type Phase = "form" | "sent" | "done" | "invalid";

/** Ohne token: Link anfordern; mit token: neues Passwort setzen. */
export default function ResetForm({ locale, token }: Props) {
  const t = createT(locale);
  const f = useForm(
    { email: "", password: "", confirm: "" },
    { email: rules.email, password: rules.newPassword, confirm: rules.confirm("password") },
  );
  const [phase, setPhase] = useState<Phase>("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const h1 = useHeadingFocus(phase);

  async function submit(e: React.SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    if (!f.validate(token ? ["password", "confirm"] : ["email"])) return;
    setBusy(true);
    const r = token
      ? await post("/api/auth/reset", { token, password: f.values.password })
      : await post("/api/auth/reset-request", { email: f.values.email });
    setBusy(false);
    if (r.status === 200 || r.status === 204) return setPhase(token ? "done" : "sent");
    if (token && classify(r) === "linkInvalid") return setPhase("invalid");
    setError(messageFor(t, r));
  }

  if (phase === "sent") {
    return (
      <>
        <div className="auth-head">
          <h1 ref={h1} tabIndex={-1}>
            {t("reset.sentTitle")}
          </h1>
        </div>
        <Notice kind="success">{t("reset.sentBody")}</Notice>
        <div className="auth-act">
          <a className="btn btn-secondary btn-block" href={`/login?lang=${locale}`}>
            <Icon name="back" size={24} />
            {t("recovery.backToLogin")}
          </a>
        </div>
      </>
    );
  }
  if (phase === "done") {
    return (
      <>
        <div className="auth-head">
          <h1 ref={h1} tabIndex={-1}>
            {t("reset.successTitle")}
          </h1>
          <p>{t("reset.successBody")}</p>
        </div>
        <div className="auth-act">
          <a className="btn btn-primary btn-block" href={`/login?lang=${locale}`}>
            {t("login.submit")}
          </a>
        </div>
      </>
    );
  }
  if (phase === "invalid") {
    return (
      <>
        <div className="auth-head">
          <h1 ref={h1} tabIndex={-1}>
            {t("reset.linkInvalidTitle")}
          </h1>
          <p>{t("reset.linkInvalidBody")}</p>
        </div>
        <div className="auth-act">
          <a className="btn btn-primary btn-block" href={`/reset?lang=${locale}`}>
            {t("reset.requestNew")}
          </a>
        </div>
      </>
    );
  }
  const pair = passwordPair(f.values.password, f.values.confirm);
  return (
    <>
      <div className="auth-head">
        <h1>{token ? t("reset.newTitle") : t("reset.requestTitle")}</h1>
        <p>{token ? t("reset.newPasswordHelp") : t("reset.requestIntro")}</p>
      </div>
      <div className="auth-msg">
        {error && <Notice kind="danger">{error}</Notice>}
        <ErrorSummary t={t} errors={f.summary} labels={{ email: t("reset.email") }} />
      </div>
      <form ref={f.root} className="authform" onSubmit={submit} noValidate>
        {token ? (
          <PasswordPair
            t={t}
            id="reset-pw"
            value={f.values.password}
            confirm={f.values.confirm}
            onChange={(field, v) => f.setValues((s) => ({ ...s, [field]: v }))}
            newLabel={t("reset.newPassword")}
            confirmLabel={t("reset.newPasswordConfirm")}
            help={t("reset.newPasswordHelp")}
            stacked
          />
        ) : (
          <Field
            t={t}
            {...f.bind("email")}
            label={t("reset.email")}
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            reserve
          />
        )}
        <div className="auth-act">
          <Button
            block
            type="submit"
            disabled={!!token && !pair.ok}
            busy={busy}
            busyLabel={token ? t("reset.saving") : t("reset.sending")}
          >
            {token ? t("reset.save") : t("reset.send")}
          </Button>
          {!token && (
            <a className="btn btn-secondary btn-block" href={`/login?lang=${locale}`}>
              <Icon name="back" size={24} />
              {t("recovery.backToLogin")}
            </a>
          )}
        </div>
      </form>
    </>
  );
}
