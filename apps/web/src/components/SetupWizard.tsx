import { useEffect, useRef, useState } from "react";
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import { createT, type Locale } from "@hysocial/i18n";
import { post, type ApiResult } from "../lib/client.ts";
import {
  pasteCheckPhase,
  setupCheckPhase,
  setupMessage,
  setupTokenFrom,
  settleCreate,
} from "../lib/outcome.ts";
import { rules, useForm } from "../lib/useForm.ts";
import { useHeadingFocus } from "../lib/useHeadingFocus.ts";
import { passwordPair } from "../lib/password.ts";
import PasswordPair from "./PasswordPair.tsx";
import { Button, ErrorSummary, Field, Icon, Notice } from "./ui.tsx";

type Phase = "paste" | "checking" | "invalid" | "gone" | "account" | "method" | "codes" | "done";
const STEPS = ["step1", "step2", "step3"] as const;

export default function SetupWizard({ locale, token: given }: { locale: Locale; token: string }) {
  const t = createT(locale);
  const [token, setToken] = useState(given);
  const [link, setLink] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>(given ? "checking" : "paste");
  const [method, setMethod] = useState<"passkey" | "password">("password");
  const [canPasskey, setCanPasskey] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = useRef(0); // Zähler: Antworten eines abgelösten Versuchs (Methodenwechsel) werden ignoriert
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  // Hat saas-instant die Organisation schon übergeben, fragt die Einrichtung sie nicht noch einmal ab
  const [org, setOrg] = useState<{ name: string; email: string; contactName: string } | null>(null);
  const h1 = useHeadingFocus(phase);
  const f = useForm(
    { name: "", email: "", password: "", confirm: "" },
    {
      name: rules.required,
      email: rules.email,
      password: rules.newPassword,
      confirm: rules.confirm("password"),
    },
  );

  useEffect(() => {
    const ok = browserSupportsWebAuthn();
    setCanPasskey(ok);
    if (ok) setMethod("passkey");
    if (token) check(token);
  }, []);

  function check(tok: string, pasted = false) {
    post<{ organisation?: { name: string; email: string; contactName: string } }>(
      "/api/setup/check",
      {
        token: tok,
      },
    ).then((r) => {
      const next = pasted ? pasteCheckPhase(r) : setupCheckPhase(r);
      setPhase(next);
      const known = r.status === 200 ? r.data.organisation : undefined;
      if (known) {
        // Die Kontaktadresse ist der Vorschlag für die Anmeldeadresse
        setOrg(known);
        f.setValues((s) => ({ ...s, email: known.email, name: s.name || known.contactName }));
      }
      if (next === "paste") setLinkError(t("setup.tokenInvalidBody"));
      if (next === "account" && r.status !== 204 && r.status !== 200) setError(setupMessage(t, r));
    });
  }

  function submitLink(e: React.SubmitEvent) {
    e.preventDefault();
    const tok = setupTokenFrom(link);
    if (!tok)
      return setLinkError(t(link.trim() ? "setup.tokenLinkNoToken" : "setup.tokenLinkEmpty"));
    setLinkError(null);
    setToken(tok);
    setPhase("checking");
    check(tok, true);
  }

  // Codes sind nur jetzt sichtbar: vor dem Verlassen der Seite warnen.
  useEffect(() => {
    if (phase !== "codes" || confirmed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [phase, confirmed]);

  function failed(r: ApiResult) {
    setBusy(false);
    if (r.status === 410) return setPhase("gone");
    if (r.status === 403 && r.data.error !== "csrf") return setPhase("invalid");
    setError(setupMessage(t, r));
  }

  function toMethod(e: React.SubmitEvent) {
    e.preventDefault();
    setError(null);
    if (f.validate(["name", "email"])) setPhase("method");
  }

  async function create(e: React.SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    const attempt = ++run.current;
    const account = { token, name: f.values.name, email: f.values.email };
    let body: Record<string, unknown>;
    if (method === "password") {
      if (!f.validate(["password", "confirm"])) return;
      body = { ...account, method, password: f.values.password };
    } else {
      setBusy(true);
      const o = await post<{ options: never; challengeId: string }>(
        "/api/setup/passkey-options",
        account,
      );
      if (attempt !== run.current) return;
      if (o.status !== 200) return failed(o);
      try {
        const response = await startRegistration({ optionsJSON: o.data.options });
        if (attempt !== run.current) return;
        body = { ...account, method, challengeId: o.data.challengeId, response };
      } catch (err) {
        if (attempt !== run.current) return;
        setBusy(false);
        const cancelled = err instanceof Error && err.name === "NotAllowedError";
        return setError(t(cancelled ? "errors.passkeyCancelled" : "errors.server"));
      }
    }
    setBusy(true);
    const r = await post<{ recoveryCodes: string[] }>("/api/setup", body);
    const verdict = settleCreate(attempt !== run.current, r.status);
    if (verdict === "adopt") {
      setBusy(false);
      setCodes(r.data.recoveryCodes);
      return setPhase("codes");
    }
    if (verdict === "handle") failed(r);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setHint(t("setup.recoveryCopied"));
      setTimeout(() => setHint(null), 2000);
    } catch {
      setHint(t("setup.recoveryCopyFailed"));
    }
  }

  function download() {
    const text = `${t("setup.recoveryTitle")}\n${new Date().toLocaleDateString("sv")}\n\n${codes.join("\n")}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), {
      href: url,
      download: t("setup.recoveryFileName"),
    });
    a.click();
    URL.revokeObjectURL(url);
    setHint(t("setup.recoveryDownloaded"));
  }

  function finish() {
    if (!confirmed) return setHint(t("setup.recoveryNeedConfirm"));
    setCodes([]);
    setPhase("done");
  }

  const stepNo = phase === "account" ? 1 : phase === "method" ? 2 : 3;
  const login = `/login?lang=${locale}`;

  if (phase === "checking") {
    return (
      <div className="auth-head" aria-busy="true">
        <h1>{t("setup.title")}</h1>
        <p role="status">{t("setup.checking")}</p>
      </div>
    );
  }
  if (phase === "paste") {
    return (
      <>
        <div className="auth-head">
          <h1 ref={h1} tabIndex={-1}>
            {t("setup.tokenMissingTitle")}
          </h1>
          <p>{t("setup.tokenMissingBody")}</p>
        </div>
        <div className="auth-msg">{linkError && <Notice kind="danger">{linkError}</Notice>}</div>
        <form className="authform" onSubmit={submitLink} noValidate>
          <Field
            t={t}
            id="setup-link"
            label={t("setup.tokenLink")}
            help={t("setup.tokenLinkHelp")}
            value={link}
            onChange={setLink}
            autoComplete="off"
          />
          <div className="auth-act">
            <Button block type="submit">
              {t("app.continue")}
            </Button>
          </div>
        </form>
        <p className="help">{t("setup.tokenMissingHelp")}</p>
      </>
    );
  }
  if (phase === "invalid") {
    return (
      <>
        <div className="auth-head">
          <h1 ref={h1} tabIndex={-1}>
            {t("setup.tokenInvalidTitle")}
          </h1>
        </div>
        <Notice kind="danger">{t("setup.tokenInvalidBody")}</Notice>
        <div className="auth-act">
          <button
            type="button"
            className="btn btn-secondary btn-block"
            onClick={() => setPhase("paste")}
          >
            {t("setup.tokenRetry")}
          </button>
        </div>
      </>
    );
  }
  if (phase === "gone") {
    return (
      <>
        <div className="auth-head">
          <h1 ref={h1} tabIndex={-1}>
            {t("setup.alreadyDoneTitle")}
          </h1>
          <p>{t("setup.alreadyDoneBody")}</p>
        </div>
        <div className="auth-act">
          <a className="btn btn-primary btn-block" href={login}>
            {t("setup.goToLogin")}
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
            {t("setup.successTitle")}
          </h1>
          <p>{t("setup.successBody")}</p>
        </div>
        <div className="auth-act">
          <a className="btn btn-primary btn-block" href="/admin">
            {t("admin.overviewTitle")}
          </a>
        </div>
      </>
    );
  }

  const step = (
    <p className="help num">
      {t("setup.stepOf", { current: stepNo, total: 3 })}: {t(`setup.${STEPS[stepNo - 1]!}`)}
    </p>
  );
  const pair = passwordPair(f.values.password, f.values.confirm);
  const locked = method === "password" && !pair.ok;

  return (
    <>
      {phase === "account" && (
        <>
          <div className="auth-head">
            <h1 ref={h1} tabIndex={-1}>
              {t("setup.title")}
            </h1>
            <p>{t("setup.intro")}</p>
            {step}
          </div>
          {org && (
            <Notice kind="info">
              <p>
                <strong>{t("setup.orgKnownTitle")}</strong>
              </p>
              <p>{t("setup.orgKnownBody", { name: org.name })}</p>
            </Notice>
          )}
          <div className="auth-msg">
            {error && <Notice kind="danger">{error}</Notice>}
            <ErrorSummary
              t={t}
              errors={f.summary}
              labels={{ name: t("setup.name"), email: t("setup.email") }}
            />
          </div>
          <form ref={f.root} className="authform" onSubmit={toMethod} noValidate>
            <Field
              t={t}
              {...f.bind("name")}
              label={t("setup.name")}
              help={t("setup.nameHelp")}
              autoComplete="name"
              required
              reserve
            />
            <Field
              t={t}
              {...f.bind("email")}
              label={t("setup.email")}
              help={t("setup.emailHelp")}
              type="email"
              inputMode="email"
              autoComplete="email"
              required
              reserve
            />
            <div className="auth-act">
              <Button block type="submit">
                {t("app.continue")}
              </Button>
            </div>
          </form>
        </>
      )}

      {phase === "method" && (
        <>
          <div className="auth-head">
            <h1 ref={h1} tabIndex={-1}>
              {t("setup.step2")}
            </h1>
            {step}
          </div>
          <div className="auth-msg">{error && <Notice kind="danger">{error}</Notice>}</div>
          <form ref={f.root} className="authform" onSubmit={create} noValidate>
            <fieldset className="methods">
              <legend>{t("setup.methodTitle")}</legend>
              {(["passkey", "password"] as const).map((m) => {
                const disabled = m === "passkey" && !canPasskey;
                const name = m === "passkey" ? "methodPasskey" : "methodPassword";
                return (
                  <label key={m} className="radio-card" aria-disabled={disabled || undefined}>
                    <input
                      type="radio"
                      name="method"
                      value={m}
                      checked={method === m}
                      disabled={disabled || busy}
                      onChange={() => {
                        run.current++;
                        setBusy(false);
                        setError(null);
                        setMethod(m);
                      }}
                    />
                    <span>
                      <strong>{t(`setup.${name}`)}</strong>
                      <span className="help">
                        {disabled ? t("errors.passkeyUnsupported") : t(`setup.${name}Help`)}
                      </span>
                    </span>
                  </label>
                );
              })}
            </fieldset>
            {method === "password" && (
              <PasswordPair
                t={t}
                id="setup-pw"
                value={f.values.password}
                confirm={f.values.confirm}
                onChange={(field, v) => f.setValues((s) => ({ ...s, [field]: v }))}
                newLabel={t("setup.password")}
                confirmLabel={t("setup.passwordConfirm")}
                help={t("setup.methodPasswordHelp")}
                stacked
              />
            )}
            <div className="auth-act">
              <Button
                block
                type="submit"
                disabled={locked}
                busy={busy}
                busyLabel={
                  method === "passkey" ? t("setup.createPasskeyBusy") : t("setup.creating")
                }
              >
                {method === "passkey" ? t("setup.createPasskey") : t("setup.createAccount")}
              </Button>
              <button
                type="button"
                className="btn btn-secondary btn-block"
                disabled={busy}
                onClick={() => {
                  setError(null);
                  f.clearSummary();
                  setPhase("account");
                }}
              >
                <Icon name="back" size={24} />
                {t("app.back")}
              </button>
            </div>
          </form>
        </>
      )}

      {phase === "codes" && (
        <>
          <div className="auth-head">
            <h1 ref={h1} tabIndex={-1}>
              {t("setup.recoveryTitle")}
            </h1>
            <p>{t("setup.recoveryIntro")}</p>
            {step}
          </div>
          <Notice kind="warning">{t("setup.recoveryWarning")}</Notice>
          <ol className="codes" aria-label={t("setup.recoveryListLabel")}>
            {codes.map((c) => (
              <li key={c} className="mono">
                {c}
              </li>
            ))}
          </ol>
          <div className="actions">
            <Button kind="secondary" type="button" onClick={copy}>
              {t("setup.recoveryCopy")}
            </Button>
            <Button kind="secondary" type="button" onClick={download}>
              {t("setup.recoveryDownload")}
            </Button>
          </div>
          <p className="help" role="status">
            {hint}
          </p>
          <label className="check">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            <span>{t("setup.recoveryConfirm")}</span>
          </label>
          <button
            type="button"
            className="btn btn-primary btn-block"
            aria-disabled={!confirmed}
            onClick={finish}
          >
            {t("setup.recoveryDone")}
          </button>
        </>
      )}
    </>
  );
}
