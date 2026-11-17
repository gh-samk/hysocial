import { useEffect, useState } from "react";
import { browserSupportsWebAuthn, startAuthentication } from "@simplewebauthn/browser";
import { createT, type Locale } from "@hysocial/i18n";
import { post, type ApiResult } from "../lib/client.ts";
import { classify, messageFor, waitMinutes } from "../lib/outcome.ts";
import { rules, useForm } from "../lib/useForm.ts";
import { Button, ErrorSummary, Field, Notice } from "./ui.tsx";

type Props = { locale: Locale; resetAvailable: boolean; status?: "loggedOut" | "expired" };
type Result = ApiResult;

export default function LoginForm({ locale, resetAvailable, status }: Props) {
  const t = createT(locale);
  const q = locale === "de" ? "?lang=de" : "?lang=en";
  const [passkey, setPasskey] = useState(false);
  useEffect(() => setPasskey(browserSupportsWebAuthn()), []);
  const f = useForm({ email: "", password: "" }, { email: rules.email, password: rules.password });
  const [busy, setBusy] = useState<"password" | "passkey" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);

  function fail(r: Result) {
    setBusy(null);
    if (r.status === 401) {
      setError(t("errors.credentials"));
      f.setValues((s) => ({ ...s, password: "" }));
      document.getElementById("email")?.focus();
      return;
    }
    setError(messageFor(t, r));
    if (classify(r) === "limited") {
      setBlocked(true);
      setTimeout(() => setBlocked(false), waitMinutes(r) * 60_000);
    }
  }
  const done = (r: Result) => (r.status === 200 ? location.assign("/admin") : fail(r));

  async function submit(e: React.SubmitEvent) {
    e.preventDefault();
    if (busy || blocked) return;
    setError(null);
    if (!f.validate(["email", "password"])) return;
    setBusy("password");
    done(await post("/api/auth/login", { email: f.values.email, password: f.values.password }));
  }

  async function withPasskey() {
    if (busy || blocked) return;
    setError(null);
    setBusy("passkey");
    const o = await post<{ options: never; challengeId: string }>("/api/auth/passkey/options");
    if (o.status !== 200) return fail(o);
    let response;
    try {
      response = await startAuthentication({ optionsJSON: o.data.options });
    } catch {
      setBusy(null);
      return setError(t("errors.passkeyCancelled"));
    }
    done(await post("/api/auth/passkey/login", { challengeId: o.data.challengeId, response }));
  }

  return (
    <>
      <h1>{t("login.title")}</h1>
      {status === "loggedOut" && <Notice kind="success">{t("login.loggedOut")}</Notice>}
      {status === "expired" && <Notice kind="warning">{t("login.sessionExpired")}</Notice>}
      <p>{t("login.intro")}</p>
      {error && <Notice kind="danger">{error}</Notice>}
      {passkey && (
        <>
          <Button
            block
            busy={busy === "passkey"}
            busyLabel={t("login.passkeyBusy")}
            aria-disabled={blocked || undefined}
            type="button"
            onClick={withPasskey}
          >
            {t("login.passkey")}
          </Button>
          <p className="divider">
            <span>{t("login.or")}</span>
          </p>
        </>
      )}
      <form ref={f.root} onSubmit={submit} noValidate>
        <ErrorSummary
          t={t}
          errors={f.summary}
          labels={{ email: t("login.email"), password: t("login.password") }}
        />
        <Field
          t={t}
          {...f.bind("email")}
          label={t("login.email")}
          type="email"
          inputMode="email"
          autoComplete="username webauthn"
          required
        />
        <Field
          t={t}
          {...f.bind("password")}
          label={t("login.password")}
          type="password"
          autoComplete="current-password"
          required
        />
        <Button
          block
          kind={passkey ? "secondary" : "primary"}
          type="submit"
          aria-disabled={blocked || undefined}
          busy={busy === "password"}
          busyLabel={t("login.submitting")}
        >
          {t("login.submit")}
        </Button>
      </form>
      <ul className="links">
        {resetAvailable && (
          <li>
            <a href={`/reset${q}`}>{t("login.forgot")}</a>
          </li>
        )}
        <li>
          <a href={`/login/recovery${q}`}>{t("login.recovery")}</a>
        </li>
      </ul>
    </>
  );
}
