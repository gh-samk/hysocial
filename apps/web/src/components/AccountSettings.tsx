import { useEffect, useRef, useState, type ReactNode } from "react";
import { startRegistration, browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { createT, type Locale } from "@hysocial/i18n";
import { hasPassword as hasPasswordIn, removeOutcome, type Credential } from "../lib/account.ts";
import { post, type ApiResult } from "../lib/client.ts";
import { classify, messageFor } from "../lib/outcome.ts";
import { dialogResult, reauthStep } from "../lib/reauth.ts";
import { rules, useForm } from "../lib/useForm.ts";
import { passwordPair } from "../lib/password.ts";
import PasskeyList from "./PasskeyList.tsx";
import ReauthDialog from "./ReauthDialog.tsx";
import PasswordPair from "./PasswordPair.tsx";
import ProfileSheet from "./ProfileSheet.tsx";
import RecoveryCodes from "./RecoveryCodes.tsx";
import { Button, ErrorSummary, Field, Notice, type T } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  credentials: Credential[];
  name: string;
  email: string;
};

/** Aktion, die Re-Auth verlangen kann; `action` wird mit dem Passwort (oder ohne) wiederholt. */
type Pending = {
  title: string;
  body: string;
  confirmLabel?: string;
  tone?: "danger";
  /** Vorab bestätigen lassen (Entfernen), statt erst ohne Passwort zu versuchen. */
  confirmFirst?: boolean;
  action: (password?: string) => Promise<ApiResult>;
  done: (r: ApiResult) => void;
  /** Dialog abgebrochen: wartende Zustände der Aktion beenden. */
  cancel?: () => void;
};

/** Meldung mit Fokus beim Erscheinen (Erfolg/Fehler nach einer Aktion). */
function Say({ kind, children }: { kind: "success" | "danger"; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div ref={ref} tabIndex={-1} className="say">
      <Notice kind={kind}>{children}</Notice>
    </div>
  );
}

const toLogin = (locale: string) => location.assign(`/login?lang=${locale}&status=expired`);

export default function AccountSettings({ locale, csrf, credentials, ...initial }: Props) {
  const t: T = createT(locale);
  const [items, setItems] = useState(credentials);
  const [listState, setListState] = useState<"ready" | "loading" | "error">("ready");
  const [supported, setSupported] = useState(true);
  const [pending, setPending] = useState<Pending | null>(null);
  const password = hasPasswordIn(items);
  const [profile, setProfile] = useState({ name: initial.name, email: initial.email });
  const [editing, setEditing] = useState<"name" | "email" | null>(null);
  const [profileMessage, setProfileMessage] = useState<ReactNode>(null);

  useEffect(() => setSupported(browserSupportsWebAuthn()), []);

  async function reload() {
    setListState("loading");
    const r = await post<{ items: Credential[] }>(
      "/api/auth/credentials",
      undefined,
      undefined,
      "GET",
    );
    if (r.status === 401) return toLogin(locale);
    if (r.status !== 200) return setListState("error");
    setItems(r.data.items);
    setListState("ready");
  }

  /** Erst ohne Passwort versuchen; verlangt die API Re-Auth, fragt der Dialog (nie bei frischer Sitzung ohne Passwort-Konto). */
  async function guarded(p: Pending) {
    if (!p.confirmFirst) {
      const r = await p.action();
      if (reauthStep(r).kind !== "need") return p.done(r);
    }
    setPending(p);
  }

  async function dialogSubmit(pw: string) {
    const p = pending!;
    const r = await p.action(pw || undefined);
    const result = dialogResult(reauthStep(r, pw));
    if (result.ok) {
      setPending(null);
      p.done(r);
    }
    return result;
  }

  /** Gemeinsame Fehler (Limit, Netz, Origin) mit ihrem Text, sonst die Meldung der Aktion. */
  const failText = (r: ApiResult, fallback: Parameters<T>[0]) =>
    ["limited", "busy", "network", "csrf"].includes(classify(r)) ? messageFor(t, r) : t(fallback);

  // ---- Name und E-Mail ----
  function closeProfile(kind: "name" | "email") {
    setEditing(null);
    setTimeout(() => document.getElementById(`change-${kind}`)?.focus());
  }

  /** Fehlertext, null bei Erfolg (Sheet schließt, Fokus zurück auf "Ändern"), undefined bei Abbruch des Passwortdialogs. */
  async function saveProfile(kind: "name" | "email", value: string) {
    const failure = (r: ApiResult) =>
      r.status === 409 ? t("account.whoEmailTaken") : failText(r, "account.whoError");
    const finish = (r: ApiResult): string | null => {
      if (r.status === 401) {
        toLogin(locale);
        return null;
      }
      if (r.status !== 200) return failure(r);
      setProfile((p) => ({ ...p, [kind]: value }));
      setProfileMessage(
        <Say kind="success">
          {t(kind === "name" ? "account.whoNameSaved" : "account.whoEmailSaved")}
        </Say>,
      );
      closeProfile(kind);
      return null;
    };
    if (kind === "name")
      return finish(await post(`/api/auth/profile/name`, { name: value }, csrf, "PUT"));
    return new Promise<string | null | undefined>(
      (resolve) =>
        void guarded({
          title: t("account.whoEmailTitle"),
          body: t("account.whoEmailReauth"),
          confirmFirst: true,
          cancel: () => resolve(undefined),
          action: (pw) =>
            post(`/api/auth/profile/email`, { email: value, currentPassword: pw }, csrf, "PUT"),
          done: (r) => resolve(finish(r)),
        }),
    );
  }

  // ---- Passkeys ----
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [listMessage, setListMessage] = useState<ReactNode>(null);

  async function addPasskey(label: string): Promise<boolean> {
    setAdding(true);
    setAddError(null);
    setListMessage(null);
    const finish = (error: string | null) => {
      setAdding(false);
      setAddError(error);
      return error === null;
    };
    return new Promise<boolean>((resolve) =>
      guarded({
        title: t("account.passkeyAdd"),
        body: t("reauth.body"),
        cancel: () => {
          setAdding(false);
          resolve(false);
        },
        action: (pw) =>
          post<{ options: never; challengeId: string }>(
            "/api/auth/passkey/register-options",
            { currentPassword: pw },
            csrf,
          ),
        done: async (r) => {
          if (r.status === 401) return toLogin(locale);
          const o = r.data as { options: never; challengeId: string };
          if (r.status !== 200) return resolve(finish(failText(r, "account.passkeyAddError")));
          try {
            const response = await startRegistration({ optionsJSON: o.options });
            const saved = await post(
              "/api/auth/passkey/register",
              { challengeId: o.challengeId, response, ...(label ? { label } : {}) },
              csrf,
            );
            if (saved.status !== 204)
              return resolve(finish(failText(saved, "account.passkeyAddError")));
          } catch (err) {
            const cancelled = err instanceof Error && err.name === "NotAllowedError";
            return resolve(
              finish(t(cancelled ? "errors.passkeyCancelled" : "account.passkeyAddError")),
            );
          }
          setListMessage(<Say kind="success">{t("account.passkeyAdded")}</Say>);
          void reload();
          resolve(finish(null));
        },
      }),
    );
  }

  function removePasskey(item: Credential) {
    const name =
      item.label?.trim() ||
      t(item.type === "password" ? "account.kindPassword" : "account.passkeyUnnamed");
    setRemoveError(null);
    setListMessage(null);
    void guarded({
      title: t("account.removeTitle"),
      body: t("account.removeBody", { name }),
      confirmLabel: t("account.removeConfirm"),
      tone: "danger",
      confirmFirst: true,
      action: (pw) =>
        post(
          `/api/auth/credentials/${encodeURIComponent(item.id)}`,
          { currentPassword: pw },
          csrf,
          "DELETE",
        ),
      done: (r) => {
        const outcome = removeOutcome(r);
        if (outcome === "unauthorized") return toLogin(locale);
        if (outcome === "removed") {
          setListMessage(<Say kind="success">{t("account.removed")}</Say>);
          return void reload();
        }
        setRemoveError(
          outcome === "last" ? t("account.removeLast") : failText(r, "account.removeError"),
        );
      },
    });
  }

  // ---- Passwort ----
  const f = useForm(
    { currentPassword: "", newPassword: "", repeatPassword: "" },
    {
      currentPassword: rules.password,
      newPassword: rules.newPassword,
      repeatPassword: rules.confirm("newPassword"),
    },
  );
  const [saving, setSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);

  async function changePassword(e: React.SyntheticEvent) {
    e.preventDefault();
    if (saving || !passwordPair(f.values.newPassword, f.values.repeatPassword).ok) return;
    if (!f.validate(["currentPassword"])) return;
    setSaving(true);
    setPwError(null);
    const { currentPassword, newPassword } = f.values;
    const r = await post(
      "/api/auth/password",
      { password: newPassword, currentPassword },
      csrf,
      "PUT",
    );
    setSaving(false);
    if (r.status === 401) return toLogin(locale);
    const step = reauthStep(r, currentPassword);
    if (step.kind === "wrong") {
      f.setValues({ ...f.values, currentPassword: "" });
      f.setErrors({ currentPassword: "account.passwordWrong" });
      return void document.getElementById("currentPassword")?.focus();
    }
    if (r.status === 200) return setChanged(true);
    setPwError(failText(r, "account.passwordError"));
  }

  // ---- Wiederherstellungscodes ----
  const [codes, setCodes] = useState<string[] | null>(null);
  const [generating, setGenerating] = useState(false);
  const [codesError, setCodesError] = useState<string | null>(null);
  const [codesHidden, setCodesHidden] = useState(false);

  async function regenerate() {
    setGenerating(true);
    setCodesError(null);
    setCodesHidden(false);
    await guarded({
      title: t("account.codesReauthTitle"),
      body: t("account.codesReauthBody"),
      cancel: () => setGenerating(false),
      action: (pw) =>
        post<{ recoveryCodes: string[] }>(
          "/api/auth/recovery-codes",
          { currentPassword: pw },
          csrf,
        ),
      done: (r) => {
        setGenerating(false);
        if (r.status === 401) return toLogin(locale);
        const list = (r.data as { recoveryCodes?: string[] }).recoveryCodes;
        if (r.status === 200 && list) return setCodes(list);
        setCodesError(failText(r, "account.codesError"));
      },
    });
  }

  const labels = {
    currentPassword: t("account.passwordCurrent"),
    newPassword: t("account.passwordNew"),
    repeatPassword: t("account.passwordRepeat"),
  };

  return (
    <div className="grid12">
      <section aria-labelledby="who-title" className="panel s12 stack4">
        <h2 className="panel-h" id="who-title">
          {t("account.whoTitle")}
        </h2>
        <dl className="kv kv-acct">
          {(["name", "email"] as const).map((kind) => (
            <div key={kind}>
              <dt>{t(kind === "name" ? "setup.name" : "setup.email")}</dt>
              <dd>{profile[kind]}</dd>
              <button
                type="button"
                id={`change-${kind}`}
                className="btn btn-secondary"
                aria-label={t("account.whoChangeAria", {
                  field: t(kind === "name" ? "setup.name" : "setup.email"),
                })}
                onClick={() => {
                  setProfileMessage(null);
                  setEditing(kind);
                }}
              >
                {t("account.whoChange")}
              </button>
            </div>
          ))}
        </dl>
        {profileMessage}
        {editing && (
          <ProfileSheet
            t={t}
            locale={locale}
            kind={editing}
            current={profile[editing]}
            onSave={(v) => saveProfile(editing, v)}
            onClose={() => setEditing(null)}
          />
        )}
      </section>

      <section aria-labelledby="methods-title" className="panel s7 stack4">
        <h2 className="panel-h" id="methods-title">
          {t("account.methodsTitle")}
        </h2>
        <p className="help">{t("account.methodsIntro")}</p>
        <PasskeyList
          t={t}
          locale={locale}
          items={items}
          state={listState}
          supported={supported}
          adding={adding}
          addError={addError}
          removeError={removeError}
          message={listMessage}
          onAdd={addPasskey}
          onRemove={removePasskey}
          onRetry={reload}
        />
      </section>

      <section aria-labelledby="codes-title" className="panel s5 stack4">
        <h2 className="panel-h" id="codes-title">
          {t("account.codesTitle")}
        </h2>
        <p className="help">{t("account.codesIntro")}</p>
        {codes ? (
          <RecoveryCodes
            t={t}
            codes={codes}
            onDone={() => {
              setCodes(null);
              setCodesHidden(true);
            }}
          />
        ) : (
          <>
            <Notice kind="warning">{t("account.codesWarn")}</Notice>
            {codesError && <Notice kind="danger">{codesError}</Notice>}
            {codesHidden && <Say kind="success">{t("account.codesHidden")}</Say>}
            <Button
              kind="secondary"
              type="button"
              busy={generating}
              busyLabel={t("account.codesGenerating")}
              onClick={regenerate}
            >
              {t("account.codesRegenerate")}
            </Button>
          </>
        )}
      </section>

      <section aria-labelledby="password-title" className="panel s12 stack4">
        <h2 className="panel-h" id="password-title">
          {t("account.passwordTitle")}
        </h2>
        {!password ? (
          <p className="help">{t("account.passwordNone")}</p>
        ) : changed ? (
          <>
            <Say kind="success">{t("account.passwordChanged")}</Say>
            <a className="btn btn-primary" href={`/login?lang=${locale}`}>
              {t("account.passwordToLogin")}
            </a>
          </>
        ) : (
          <form ref={f.root} className="stack4" onSubmit={changePassword} noValidate>
            <p className="help">{t("account.passwordIntro")}</p>
            <ErrorSummary t={t} errors={f.summary} labels={labels} />
            <Field
              t={t}
              type="password"
              label={labels.currentPassword}
              autoComplete="current-password"
              readOnly={saving}
              {...f.bind("currentPassword")}
            />
            <PasswordPair
              t={t}
              id="account-pw"
              value={f.values.newPassword}
              confirm={f.values.repeatPassword}
              onChange={(field, v) =>
                f.setValues((s) => ({
                  ...s,
                  [field === "password" ? "newPassword" : "repeatPassword"]: v,
                }))
              }
              newLabel={labels.newPassword}
              confirmLabel={labels.repeatPassword}
              help={t("account.passwordNewHelp")}
            />
            {pwError && <Notice kind="danger">{pwError}</Notice>}
            <Button
              type="submit"
              busy={saving}
              busyLabel={t("account.passwordSaving")}
              aria-disabled={
                !f.values.currentPassword ||
                !passwordPair(f.values.newPassword, f.values.repeatPassword).ok
                  ? true
                  : undefined
              }
            >
              {t("account.passwordSave")}
            </Button>
          </form>
        )}
      </section>

      <ReauthDialog
        t={t}
        locale={locale}
        open={pending !== null}
        title={pending?.title ?? ""}
        body={pending?.body ?? ""}
        confirmLabel={pending?.confirmLabel}
        tone={pending?.tone}
        hasPassword={password}
        confirmFirst={pending?.confirmFirst}
        onSubmit={dialogSubmit}
        onClose={() => {
          pending?.cancel?.();
          setPending(null);
        }}
      />
    </div>
  );
}
