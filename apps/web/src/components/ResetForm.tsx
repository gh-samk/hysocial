import { useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { classify, messageFor } from "../lib/outcome.ts";
import { rules, useForm } from "../lib/useForm.ts";
import { useHeadingFocus } from "../lib/useHeadingFocus.ts";
import { Button, ErrorSummary, Field, Notice } from "./ui.tsx";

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
        <h1 ref={h1} tabIndex={-1}>
          {t("reset.sentTitle")}
        </h1>
        <Notice kind="success">{t("reset.sentBody")}</Notice>
      </>
    );
  }
  if (phase === "done") {
    return (
      <>
        <h1 ref={h1} tabIndex={-1}>
          {t("reset.successTitle")}
        </h1>
        <p>{t("reset.successBody")}</p>
        <a className="btn btn-primary btn-block" href={`/login?lang=${locale}`}>
          {t("login.submit")}
        </a>
      </>
    );
  }
  if (phase === "invalid") {
    return (
      <>
        <h1 ref={h1} tabIndex={-1}>
          {t("reset.linkInvalidTitle")}
        </h1>
        <p>{t("reset.linkInvalidBody")}</p>
        <a className="btn btn-primary btn-block" href={`/reset?lang=${locale}`}>
          {t("reset.requestNew")}
        </a>
      </>
    );
  }
  return (
    <>
      <h1>{token ? t("reset.newTitle") : t("reset.requestTitle")}</h1>
      {!token && <p>{t("reset.requestIntro")}</p>}
      {error && <Notice kind="danger">{error}</Notice>}
      <form ref={f.root} onSubmit={submit} noValidate>
        <ErrorSummary
          t={t}
          errors={f.summary}
          labels={{
            email: t("reset.email"),
            password: t("reset.newPassword"),
            confirm: t("reset.newPasswordConfirm"),
          }}
        />
        {token ? (
          <>
            <Field
              t={t}
              {...f.bind("password")}
              label={t("reset.newPassword")}
              help={t("reset.newPasswordHelp")}
              type="password"
              autoComplete="new-password"
              required
            />
            <Field
              t={t}
              {...f.bind("confirm")}
              label={t("reset.newPasswordConfirm")}
              type="password"
              autoComplete="new-password"
              required
            />
          </>
        ) : (
          <Field
            t={t}
            {...f.bind("email")}
            label={t("reset.email")}
            type="email"
            inputMode="email"
            autoComplete="email"
            required
          />
        )}
        <Button
          block
          type="submit"
          busy={busy}
          busyLabel={token ? t("reset.saving") : t("reset.sending")}
        >
          {token ? t("reset.save") : t("reset.send")}
        </Button>
      </form>
    </>
  );
}
