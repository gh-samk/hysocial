import { useEffect, useState } from "react";
import type { Key } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { classify, messageFor } from "../lib/outcome.ts";
import {
  backupReasonKey,
  backupTestOutcome,
  reauthHeaders,
  type BackupTargetView,
  type ReauthAction,
} from "../lib/ops.ts";
import { Button, Icon, Notice, Pill, type T } from "./ui.tsx";

type Props = {
  t: T;
  csrf: string;
  initial: BackupTargetView;
  /** Re-Auth-Zwischenabfrage wie beim Export (DataPanel). */
  guard: (p: ReauthAction) => void;
  /** Das Ziel wurde gespeichert: die Liste lädt neu. */
  onSaved: () => void;
};

type Test =
  { state: "idle" | "testing" | "ok" } | { state: "fail"; key: Key | null; text?: string };
type Form = Omit<BackupTargetView, "secretSet"> & { secret: string };

const formOf = (v: BackupTargetView): Form => ({
  target: v.target,
  endpoint: v.endpoint,
  region: v.region,
  bucket: v.bucket,
  prefix: v.prefix,
  accessKey: v.accessKey,
  secret: "",
});

function Input({
  id,
  label,
  value,
  help,
  type = "text",
  autoComplete = "off",
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  help?: string;
  type?: "text" | "url" | "password";
  autoComplete?: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type={type}
        value={value}
        autoComplete={autoComplete}
        autoCapitalize="off"
        spellCheck={false}
        aria-describedby={help ? `${id}-help` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {help && (
        <p id={`${id}-help`} className="help">
          {help}
        </p>
      )}
    </div>
  );
}

/**
 * Speicherort der Sicherungen: Server (Standard) oder S3. Bei S3 gibt es "Speichern" erst nach einem erfolgreichen Test
 * genau dieser Werte; das Secret steht nur im Eingabefeld, solange es getippt wird, und kommt nie vom Server zurück.
 */
export default function BackupTarget({ t, csrf, initial, guard, onSaved }: Props) {
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(formOf(initial));
  const [changing, setChanging] = useState(false); // "Ändern" am gespeicherten Secret
  const [test, setTest] = useState<Test>({ state: "idle" });
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ kind: "success" | "danger"; text: string } | null>(null);

  const s3 = form.target === "s3";
  const changedAccess =
    form.endpoint.trim() !== saved.endpoint || form.accessKey.trim() !== saved.accessKey;
  // Ohne neues Secret gilt das gespeicherte, aber nur bei gleichem Endpunkt und Access Key (so verlangt es die API).
  const secretInput = !saved.secretSet || changing || changedAccess;
  const dirty =
    form.target !== saved.target ||
    (s3 &&
      (form.endpoint.trim() !== saved.endpoint ||
        form.region.trim() !== saved.region ||
        form.bucket.trim() !== saved.bucket ||
        form.prefix.trim() !== saved.prefix ||
        form.accessKey.trim() !== saved.accessKey ||
        form.secret !== ""));
  const canSave = dirty && (!s3 || test.state === "ok");

  const edit = (patch: Partial<Form>) => {
    setForm((f) => ({ ...f, ...patch }));
    setTest({ state: "idle" }); // jede Eingabe macht das Testergebnis ungültig
    setNote(null);
  };

  // Ungespeicherte Eingaben nicht beim Verlassen verlieren
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);

  const body = () => ({
    endpoint: form.endpoint.trim(),
    ...(form.region.trim() ? { region: form.region.trim() } : {}),
    bucket: form.bucket.trim(),
    prefix: form.prefix.trim(),
    accessKey: form.accessKey.trim(),
    ...(form.secret ? { secret: form.secret } : {}),
  });
  const complete =
    form.endpoint.trim() !== "" &&
    form.bucket.trim() !== "" &&
    form.accessKey.trim() !== "" &&
    (form.secret !== "" || !secretInput);

  async function runTest() {
    if (test.state === "testing") return;
    if (!complete)
      return setTest({
        state: "fail",
        key:
          form.secret === "" && secretInput
            ? "backupLoc.secretRequired"
            : "backupLoc.fieldsRequired",
      });
    setTest({ state: "testing" });
    const r = await post("/api/settings/backup/test", body(), csrf);
    if (r.status === 401) return location.assign(`/login?status=expired`);
    if (["limited", "busy", "csrf"].includes(classify(r)))
      return setTest({ state: "fail", key: null, text: messageFor(t, r) });
    const out = backupTestOutcome(r);
    setTest(out.ok ? { state: "ok" } : { state: "fail", key: out.key });
  }

  function save() {
    if (!canSave || saving) return;
    setNote(null);
    setSaving(true);
    const toLocal = form.target === "local";
    const run = (pw?: string) =>
      post<BackupTargetView>(
        "/api/settings/backup",
        toLocal ? { target: "local" } : { target: "s3", ...body() },
        csrf,
        "PUT",
        { headers: reauthHeaders(pw) },
      );
    const done = (r: Awaited<ReturnType<typeof run>>) => {
      setSaving(false);
      if (r.status === 401) return location.assign(`/login?status=expired`);
      if (r.status === 200 && typeof r.data.target === "string") {
        setSaved(r.data);
        setForm(formOf(r.data));
        setChanging(false);
        setTest({ state: "idle" });
        setNote({ kind: "success", text: t("backupLoc.saved") });
        return onSaved();
      }
      if (r.status === 422) {
        setTest({ state: "fail", key: backupReasonKey((r.data as { reason?: unknown }).reason) });
        return;
      }
      setNote({
        kind: "danger",
        text: ["limited", "busy", "network", "csrf"].includes(classify(r))
          ? messageFor(t, r)
          : t("backupLoc.saveError"),
      });
    };
    if (toLocal) return void run().then(done);
    guard({
      title: t("backupLoc.reauthTitle"),
      body: t("backupLoc.reauthBody"),
      action: (pw) => run(pw),
      done: (r) => done(r as Awaited<ReturnType<typeof run>>),
      cancel: () => setSaving(false),
    });
  }

  const help = (key: Key) => t(key);
  return (
    <form className="bkbox" noValidate aria-labelledby="h-loc" onSubmit={(e) => e.preventDefault()}>
      <div className="bkhead">
        <h3 id="h-loc">{t("backupLoc.title")}</h3>
        {dirty && (
          <Pill kind="warn" icon="warning">
            {t("backupLoc.unsaved")}
          </Pill>
        )}
      </div>
      <div className="segment" role="group" aria-label={t("backupLoc.title")}>
        {(
          [
            ["local", "server", "backupLoc.server"],
            ["s3", "cloud", "backupLoc.s3"],
          ] as const
        ).map(([v, icon, key]) => (
          <button
            key={v}
            type="button"
            aria-pressed={form.target === v}
            onClick={() => (
              setForm((f) => ({ ...f, target: v })),
              setTest({ state: "idle" }),
              setNote(null)
            )}
          >
            <Icon name={icon} size={16} />
            {t(key)}
          </button>
        ))}
      </div>
      <p className="help">{help(s3 ? "backupLoc.s3Help" : "backupLoc.serverHelp")}</p>

      {s3 ? (
        <>
          <div className="cols2">
            <Input
              id="bk-endpoint"
              type="url"
              label={t("backupLoc.endpoint")}
              help={t("backupLoc.endpointHelp")}
              value={form.endpoint}
              onChange={(endpoint) => edit({ endpoint })}
            />
            <Input
              id="bk-region"
              label={t("backupLoc.region")}
              value={form.region}
              onChange={(region) => edit({ region })}
            />
            <Input
              id="bk-bucket"
              label={t("backupLoc.bucket")}
              value={form.bucket}
              onChange={(bucket) => edit({ bucket })}
            />
            <Input
              id="bk-prefix"
              label={t("backupLoc.prefix")}
              help={t("backupLoc.prefixHelp")}
              value={form.prefix}
              onChange={(prefix) => edit({ prefix })}
            />
            <Input
              id="bk-key"
              label={t("backupLoc.accessKey")}
              value={form.accessKey}
              onChange={(accessKey) => edit({ accessKey })}
            />
            {secretInput ? (
              <Input
                id="bk-secret"
                type="password"
                autoComplete="new-password"
                label={t("backupLoc.secret")}
                value={form.secret}
                onChange={(secret) => edit({ secret })}
              />
            ) : (
              <div className="field">
                <span className="lbl-t" id="bk-secret-l">
                  {t("backupLoc.secret")}
                </span>
                <div className="secret-saved">
                  <span role="textbox" aria-readonly="true" aria-labelledby="bk-secret-l">
                    ••••••••••••
                    <Pill kind="ok" icon="circleCheck">
                      {t("backupLoc.secretSaved")}
                    </Pill>
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setChanging(true)}
                  >
                    {t("backupLoc.secretChange")}
                  </button>
                </div>
              </div>
            )}
          </div>
          <div>
            <Button
              type="button"
              kind="secondary"
              busy={test.state === "testing"}
              busyLabel={t("backupLoc.testing")}
              onClick={() => void runTest()}
            >
              <Icon name="replay" size={20} />
              {t("backupLoc.test")}
            </Button>
          </div>
          <div aria-live="polite">
            {test.state === "ok" && <Notice kind="success">{t("backupLoc.testOk")}</Notice>}
            {test.state === "fail" && (
              <Notice kind="danger">{test.text ?? t(test.key ?? "backupLoc.testFail")}</Notice>
            )}
          </div>
          <ul className="bknotes">
            {(
              ["backupLoc.secretHint", "backupLoc.encryptedHint", "backupLoc.dataHint"] as const
            ).map((k) => (
              <li key={k}>
                <Icon name="info" size={16} />
                <span>{t(k)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Notice kind="warning">{t("backup.sameDiskNote")}</Notice>
      )}
      <Notice kind="info">
        <span>
          {t("backupLoc.moveHint")}{" "}
          <a className="linkrow-inline" href="#bk-list">
            {t("backupLoc.moveLink")}
          </a>
        </span>
      </Notice>
      {s3 && dirty && test.state !== "ok" && <p className="help">{t("backupLoc.needTest")}</p>}
      <div aria-live="polite">{note && <Notice kind={note.kind}>{note.text}</Notice>}</div>
      <div>
        <Button
          type="button"
          busy={saving}
          busyLabel={t("backupLoc.save")}
          aria-disabled={!canSave || undefined}
          onClick={save}
        >
          <Icon name="floppy" size={20} />
          {t("backupLoc.save")}
        </Button>
      </div>
    </form>
  );
}
