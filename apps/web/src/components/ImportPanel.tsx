import { useEffect, useRef, useState } from "react";
import type { Key } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatBytes, formatDate } from "../lib/format.ts";
import { MEDIA_TYPES, type MediaType } from "../lib/media.ts";
import {
  importFailure,
  inspectArchive,
  reauthHeaders,
  uploadArchive,
  type Failure,
  type ImportReport,
  type Inspect,
  type ReauthAction,
  type UploadHandle,
} from "../lib/ops.ts";
import { percent, shouldEmit } from "../lib/uploadState.ts";
import { Button, Notice, Say, type T } from "./ui.tsx";

type Step = "idle" | "checking" | "report" | "uploading" | "processing" | "done" | "error";

type Props = {
  t: T;
  locale: string;
  csrf: string;
  maxBytes: number;
  settingsDefault: boolean;
  guard: (p: ReauthAction) => void;
};

const PLURAL: Record<MediaType, Key> = {
  image: "media.typeImages",
  reel: "media.typeReels",
  video: "media.typeVideos",
  podcast: "media.typePodcasts",
};

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function FailureList({ t, failure }: { t: T; failure: Failure }) {
  return (
    <ul>
      <li>
        {t(failure.key, failure.params)}
        {failure.detail && (
          <>
            {" "}
            <code>{failure.detail}</code>
          </>
        )}
      </li>
    </ul>
  );
}

export default function ImportPanel({ t, locale, csrf, maxBytes, settingsDefault, guard }: Props) {
  const [step, setStep] = useState<Step>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [check, setCheck] = useState<Inspect | null>(null);
  const [settings, setSettings] = useState(settingsDefault);
  const [starting, setStarting] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [progress, setProgress] = useState({ sent: 0, total: 0 });
  const [failure, setFailure] = useState<Failure | null>(null);
  const [result, setResult] = useState<ImportReport | null>(null);
  const upload = useRef<UploadHandle | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const chooseBtn = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  const max = formatBytes(maxBytes, locale);
  const running = step === "uploading" || step === "processing";

  // Schrittwechsel: Fokus auf die neue Überschrift (nicht beim ersten Rendern)
  useEffect(() => {
    if (first.current) first.current = false;
    else (step === "idle" ? chooseBtn : heading).current?.focus();
  }, [step]);

  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  const toLogin = () => location.assign(`/login?lang=${locale}&status=expired`);

  function reset() {
    setFile(null);
    setCheck(null);
    setCancelled(false);
    setFailure(null);
    setStep("idle");
  }

  async function choose(f: File) {
    setFile(f);
    setCheck(null);
    setCancelled(false);
    setSettings(settingsDefault);
    setStep("checking");
    setCheck(await inspectArchive(f, maxBytes, max));
    setStep("report");
  }

  function fail(f: Failure) {
    setFailure(f);
    setStep("error");
  }

  async function begin(f: File, withSettings: boolean, password?: string) {
    setProgress({ sent: 0, total: f.size });
    setStep("uploading");
    let lastAt = 0;
    const handle = uploadArchive(f, csrf, {
      settings: withSettings,
      password,
      onSent: (sent, total) => {
        const now = Date.now();
        if (!shouldEmit(lastAt, now, sent, total)) return;
        lastAt = now;
        setProgress({ sent, total });
      },
      onDone: () => setStep("processing"),
    });
    upload.current = handle;
    const r = await handle.result;
    upload.current = null;
    if (r === "aborted") {
      setCancelled(true);
      return setStep("report");
    }
    if (r.status === 201) {
      setResult(r.data as ImportReport);
      return setStep("done");
    }
    if (r.status === 401) return toLogin();
    fail(importFailure(r, max));
  }

  /**
   * Die Re-Auth läuft vorab mit leerem Body (die API prüft sie vor dem Lesen des Bodys und antwortet danach 400):
   * Ein Browser meldet bei einer frühen Antwort mitten im Upload oft nur einen Netzwerkfehler statt 403.
   */
  function start() {
    if (!file || check?.ok !== true) return;
    const f = file;
    const withSettings = check.info.settings && settings;
    setCancelled(false);
    setStarting(true);
    guard({
      title: t("import.reauthTitle"),
      body: t("import.reauthBody"),
      action: (pw) => post("/api/import", undefined, csrf, "POST", { headers: reauthHeaders(pw) }),
      cancel: () => setStarting(false),
      done: (r, pw) => {
        setStarting(false);
        if (r.status === 401) return toLogin();
        if (r.status !== 400) return fail(importFailure(r, max));
        void begin(f, withSettings, pw);
      },
    });
  }

  return (
    <section id="import" aria-labelledby="import-title" className="panel s6 stack4">
      <h2 className="panel-h" id="import-title">
        {t("import.title")}
      </h2>
      <p>{t("import.intro")}</p>
      <ul>
        <li>{t("import.noteAdditive")}</li>
        <li>{t("import.noteProcessing")}</li>
        <li>{t("import.noteNever")}</li>
      </ul>

      <input
        ref={picker}
        type="file"
        hidden
        accept=".tar,application/x-tar"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = ""; // dieselbe Datei lässt sich erneut wählen
          if (f) void choose(f);
        }}
      />

      {step === "idle" && (
        <div className="import-step">
          <div className="data-actions">
            <button
              ref={chooseBtn}
              type="button"
              className="btn btn-secondary"
              onClick={() => picker.current?.click()}
            >
              {t("import.choose")}
            </button>
          </div>
          <p className="help">{t("import.chooseHelp", { max })}</p>
        </div>
      )}

      {step === "checking" && (
        <div className="import-step" aria-busy="true">
          <h3 ref={heading} tabIndex={-1}>
            {t("import.checking")}
          </h3>
        </div>
      )}

      {step === "report" && file && check && (
        <div className="import-step">
          <h3 ref={heading} tabIndex={-1}>
            {t("import.reportTitle")}
          </h3>
          {cancelled && <Notice kind="info">{t("import.cancelled")}</Notice>}
          <p>{t("import.reportIntro")}</p>
          <Facts
            rows={[
              [t("import.fileLabel"), <span className="wrap">{file.name}</span>],
              [t("import.reportSize"), formatBytes(file.size, locale)],
              ...(check.ok
                ? ([
                    [t("import.reportExported"), formatDate(check.info.exportedAt, locale)],
                    [t("import.reportApp"), check.info.appVersion],
                    [
                      t("import.reportMedia"),
                      <>
                        {check.info.media.toLocaleString(locale)}
                        <ul className="facts-sub">
                          {MEDIA_TYPES.filter((m) => check.info.byType[m] > 0).map((m) => (
                            <li key={m}>
                              {t("import.reportMediaLine", {
                                type: t(PLURAL[m]),
                                count: check.info.byType[m].toLocaleString(locale),
                              })}
                            </li>
                          ))}
                        </ul>
                      </>,
                    ],
                    [t("import.reportCollections"), check.info.collections.toLocaleString(locale)],
                    [t("import.reportNotes"), check.info.notes.toLocaleString(locale)],
                    [
                      t("import.reportSettings"),
                      t(
                        check.info.settings
                          ? "import.reportSettingsYes"
                          : "import.reportSettingsNo",
                      ),
                    ],
                  ] as [string, React.ReactNode][])
                : []),
            ]}
          />
          {check.ok ? (
            <>
              <Notice kind="success">{t("import.reportOk")}</Notice>
              {check.info.settings && (
                <>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={settings}
                      aria-describedby="import-settings-help"
                      onChange={(e) => setSettings(e.target.checked)}
                    />
                    <span>{t("import.optSettings")}</span>
                  </label>
                  <p id="import-settings-help" className="help">
                    {t("import.optSettingsHelp")}
                  </p>
                </>
              )}
              <div className="data-actions">
                <Button type="button" busy={starting} onClick={start}>
                  {t("import.start")}
                </Button>
                <Button type="button" kind="secondary" onClick={reset}>
                  {t("import.change")}
                </Button>
              </div>
            </>
          ) : (
            <>
              <Notice kind="danger">
                <FailureList t={t} failure={check.failure} />
              </Notice>
              <div className="data-actions">
                <Button type="button" kind="secondary" onClick={reset}>
                  {t("import.change")}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {running && (
        <div className="import-step">
          <h3 ref={heading} tabIndex={-1}>
            {t(step === "uploading" ? "import.uploading" : "import.processing")}
          </h3>
          {step === "uploading" ? (
            <div className="upload-progress">
              <progress
                value={percent(progress.sent, progress.total)}
                max={100}
                aria-label={t("import.progressAria")}
                aria-valuetext={t("import.progress", {
                  done: formatBytes(progress.sent, locale),
                  total: formatBytes(progress.total, locale),
                })}
              />
              <span className="help upload-numbers">
                {t("import.progress", {
                  done: formatBytes(progress.sent, locale),
                  total: formatBytes(progress.total, locale),
                })}
              </span>
            </div>
          ) : (
            <progress aria-label={t("import.progressAria")} />
          )}
          <p className="help">{t("import.leaveWarning")}</p>
          <div className="data-actions">
            <Button type="button" kind="secondary" onClick={() => upload.current?.abort()}>
              {t("import.cancel")}
            </Button>
          </div>
        </div>
      )}

      {step === "done" && result && (
        <div className="import-step">
          <Say kind="success">
            <p>
              <strong>{t("import.doneTitle")}</strong>
            </p>
            <p>{t("import.doneBody")}</p>
          </Say>
          <Facts
            rows={[
              [t("import.reportMedia"), result.media.toLocaleString(locale)],
              [t("import.reportCollections"), result.collections.toLocaleString(locale)],
              [t("import.reportNotes"), result.notes.toLocaleString(locale)],
              [
                t("import.reportSettings"),
                t(result.settingsApplied ? "import.reportSettingsYes" : "import.reportSettingsNo"),
              ],
              ...(result.skipped
                ? ([[t("import.doneSkipped"), result.skipped.toLocaleString(locale)]] as [
                    string,
                    string,
                  ][])
                : []),
              ...(result.renamed
                ? ([[t("import.doneRenamed"), result.renamed.toLocaleString(locale)]] as [
                    string,
                    string,
                  ][])
                : []),
            ]}
          />
          <div className="data-actions">
            <a className="btn btn-primary" href={`/admin/media?lang=${locale}`}>
              {t("import.doneLink")}
            </a>
            <Button type="button" kind="secondary" onClick={reset}>
              {t("import.another")}
            </Button>
          </div>
        </div>
      )}

      {step === "error" && failure && (
        <div className="import-step">
          <Say kind="danger">
            <p>
              <strong>{t("import.errorsTitle")}</strong>
            </p>
            <FailureList t={t} failure={failure} />
            <p>{t("import.nothingImported")}</p>
          </Say>
          <div className="data-actions">
            {failure.retry && (
              <Button type="button" onClick={start}>
                {t("app.retry")}
              </Button>
            )}
            <Button type="button" kind="secondary" onClick={reset}>
              {t("import.change")}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
