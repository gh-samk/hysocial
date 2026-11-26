import { useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { classify, messageFor, waitMinutes } from "../lib/outcome.ts";
import { rules, useForm } from "../lib/useForm.ts";
import { useHeadingFocus } from "../lib/useHeadingFocus.ts";
import { Button, ErrorSummary, Field, Icon, Notice } from "./ui.tsx";

export default function RecoveryForm({ locale }: { locale: Locale }) {
  const t = createT(locale);
  const f = useForm({ email: "", code: "" }, { email: rules.email, code: rules.required });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const h1 = useHeadingFocus(remaining);

  async function submit(e: React.SubmitEvent) {
    e.preventDefault();
    if (busy || blocked) return;
    setError(null);
    if (!f.validate(["email", "code"])) return;
    setBusy(true);
    const r = await post<{ remaining: number; minutes: number }>("/api/auth/recovery", f.values);
    setBusy(false);
    if (r.status === 200) return setRemaining(r.data.remaining);
    if (r.status === 401) {
      f.setErrors({ code: "errors.recoveryInvalid" });
      f.setValues((s) => ({ ...s, code: "" }));
      document.getElementById("code")?.focus();
      return;
    }
    setError(messageFor(t, r));
    if (classify(r) === "limited") {
      setBlocked(true);
      setTimeout(() => setBlocked(false), waitMinutes(r) * 60_000);
    }
  }

  if (remaining !== null) {
    const text =
      remaining === 0
        ? t("recovery.remainingNone")
        : remaining === 1
          ? t("recovery.remainingOne")
          : t("recovery.remaining", { count: remaining });
    return (
      <>
        <div className="auth-head">
          <h1 ref={h1} tabIndex={-1}>
            {t("recovery.successTitle")}
          </h1>
          <p>{t("recovery.successBody")}</p>
        </div>
        <Notice kind={remaining <= 1 ? "warning" : "success"}>{text}</Notice>
        <div className="auth-act">
          <a className="btn btn-primary btn-block" href="/admin">
            {t("admin.overviewTitle")}
          </a>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="auth-head">
        <h1>{t("recovery.title")}</h1>
        <p>{t("recovery.intro")}</p>
      </div>
      <div className="auth-msg">
        {error && <Notice kind="danger">{error}</Notice>}
        <ErrorSummary
          t={t}
          errors={f.summary}
          labels={{ email: t("recovery.email"), code: t("recovery.code") }}
        />
      </div>
      <form ref={f.root} className="authform" onSubmit={submit} noValidate>
        <Field
          t={t}
          {...f.bind("email")}
          label={t("recovery.email")}
          type="email"
          inputMode="email"
          autoComplete="username"
          required
          reserve
        />
        <Field
          t={t}
          {...f.bind("code")}
          label={t("recovery.code")}
          help={t("recovery.codeHelp")}
          inputMode="text"
          autoComplete="off"
          code
          required
          reserve
        />
        <div className="auth-act">
          <Button
            block
            type="submit"
            aria-disabled={blocked || undefined}
            busy={busy}
            busyLabel={t("recovery.submitting")}
          >
            {t("recovery.submit")}
          </Button>
          <a className="btn btn-secondary btn-block" href={`/login?lang=${locale}`}>
            <Icon name="back" size={24} />
            {t("recovery.backToLogin")}
          </a>
        </div>
      </form>
    </>
  );
}
