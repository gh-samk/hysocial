import { useEffect, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { parseOrigins } from "../lib/collections.ts";
import {
  EMBED_POLICIES,
  FEEDS,
  FEED_MAX,
  coverInfo,
  coverWarning,
  policyKeys,
  policyTightened,
  type SiteSettings,
} from "../lib/share.ts";
import CopyField from "./CopyField.tsx";
import { Button, Icon, Notice } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  initial: SiteSettings;
  /** Ursprung ohne Pfad (APP_URL): die Feed-Adressen sind absolut. */
  origin: string;
};

type Values = {
  embedPolicy: SiteSettings["embedPolicy"];
  origins: string;
};
const valuesOf = (s: SiteSettings): Values => ({
  embedPolicy: s.embedPolicy,
  origins: s.embedOrigins.join("\n"),
});

const POLICY_ICON = { any: "world", list: "stack", off: "circleX" } as const;

export default function ShareSettings({ locale, csrf, initial, origin }: Props) {
  const t = createT(locale);
  const [saved, setSaved] = useState(initial);
  const [values, setValues] = useState(valuesOf(initial));
  const [showOrigins, setShowOrigins] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  const dirty = JSON.stringify(values) !== JSON.stringify(valuesOf(saved));
  const originCheck = parseOrigins(values.origins);
  const listEmpty =
    values.embedPolicy === "list" &&
    originCheck.origins.length === 0 &&
    originCheck.errors.length === 0;
  const originProblems = values.embedPolicy === "list" ? originCheck.errors : [];
  const warn = coverWarning(coverInfo(initial));

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault(); // der Browser zeigt seinen eigenen Text
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  function change(patch: Partial<Values>) {
    const next = { ...values, ...patch };
    setValues(next);
    setDone(false);
  }

  const originMessages = () => [
    ...originProblems.map((o) => t(o.key, { line: o.line, value: o.value })),
    ...(listEmpty ? [t("share.originEmptyList")] : []),
  ];

  async function submit(e: React.SubmitEvent) {
    e.preventDefault();
    if (saving) return;
    setSaveFailed(false);
    setShowOrigins(true);
    if (originMessages().length) return void document.getElementById("origins")?.focus();
    setSaving(true);
    const r = await post<SiteSettings>(
      "/api/settings/site",
      {
        // PUT ersetzt alles: die Show-Angaben (Seite "Podcast") gehen unverändert mit
        title: saved.title,
        description: saved.description,
        language: saved.language,
        author: saved.author,
        category: saved.category,
        explicit: saved.explicit,
        embedPolicy: values.embedPolicy,
        // Auch bei "Überall"/"Nirgends" bleibt die gültige Liste gespeichert (der Server ersetzt sonst alles)
        embedOrigins: originCheck.origins,
      },
      csrf,
      "PUT",
    );
    setSaving(false);
    if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
    if (r.status !== 200) return setSaveFailed(true);
    setSaved(r.data);
    setValues(valuesOf(r.data));
    setDone(true);
  }

  const policy = values.embedPolicy;

  return (
    <div className="share-settings">
      <form onSubmit={submit} noValidate>
        <div className="grid12">
          <section aria-labelledby="feeds-title" className="panel s7 stack4">
            <div>
              <h2 className="panel-h" id="feeds-title">
                {t("share.feedsTitle")}
              </h2>
              <p className="help">{t("share.feedsIntro", { max: FEED_MAX })}</p>
            </div>
            <ul className="feed-list stack4">
              {FEEDS.map(([key, path]) => {
                const podcast = path === "/feed/podcasts.xml";
                return (
                  <li key={path}>
                    <CopyField
                      locale={locale}
                      label={t(key)}
                      value={`${origin}${path}`}
                      copyLabel={t("share.copy")}
                      copyAria={t("share.copyAria", { what: t(key) })}
                      describedBy={
                        podcast ? `podcast-hint${warn ? " podcast-warn" : ""}` : undefined
                      }
                    />
                    {podcast && (
                      <>
                        <p id="podcast-hint" className="help">
                          {t("share.feedsPodcastHint")}
                        </p>
                        {warn && (
                          <p id="podcast-warn" className="feed-warn">
                            <Icon name="warning" size={16} />
                            {t("share.feedsPodcastWarn")}
                          </p>
                        )}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="embed-title" className="panel s5 stack4">
            <div>
              <h2 className="panel-h" id="embed-title">
                {t("share.embedTitle")}
              </h2>
              <p className="help">{t("share.embedIntro")}</p>
            </div>
            <fieldset className="choices-set">
              <legend className="visually-hidden">{t("share.policyLegend")}</legend>
              <div className="choices one">
                {EMBED_POLICIES.map((p) => {
                  const [label, help] = policyKeys(p);
                  return (
                    <label key={p} className="choice">
                      <input
                        type="radio"
                        name="embedPolicy"
                        value={p}
                        checked={policy === p}
                        aria-describedby={`policy-help-${p}`}
                        aria-controls={p === "list" && policy === "list" ? "origins" : undefined}
                        onChange={() => !saving && change({ embedPolicy: p })}
                      />
                      <Icon name={POLICY_ICON[p]} size={24} />
                      <b>{t(label)}</b>
                      <small id={`policy-help-${p}`}>{t(help)}</small>
                    </label>
                  );
                })}
              </div>
              {policy === "list" && (
                <div className="field">
                  <label htmlFor="origins">{t("share.originsLabel")}</label>
                  <textarea
                    id="origins"
                    name="origins"
                    className="mono"
                    rows={5}
                    spellCheck={false}
                    autoCapitalize="off"
                    value={values.origins}
                    readOnly={saving}
                    aria-invalid={showOrigins && originMessages().length ? true : undefined}
                    aria-describedby={`origins-help${showOrigins && originMessages().length ? " origins-error" : ""}`}
                    onChange={(e) => change({ origins: e.target.value })}
                    onBlur={() => setShowOrigins(true)}
                  />
                  <p id="origins-help" className="help">
                    {t("share.originsHelp")}
                  </p>
                  <div id="origins-error" aria-live="polite">
                    {showOrigins && originMessages().length > 0 && (
                      <div className="field-error">
                        <Icon name="danger" />
                        <div>
                          {!listEmpty && <p>{t("share.originErrorsIntro")}</p>}
                          <ul>
                            {originMessages().map((m) => (
                              <li key={m}>{m}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
              {policyTightened(saved.embedPolicy, policy) && (
                <div role="status">
                  <Notice kind="warning">{t("share.changedNote")}</Notice>
                </div>
              )}
            </fieldset>
          </section>
        </div>

        <div className="save-bar" aria-live="polite">
          {dirty && <p className="help">{t("media.unsaved")}</p>}
          {saveFailed && <Notice kind="danger">{t("share.saveError")}</Notice>}
          {done && !dirty && <Notice kind="success">{t("share.saved")}</Notice>}
        </div>
        <div className="actions">
          <Button type="submit" busy={saving} busyLabel={t("share.saving")}>
            {t("share.save")}
          </Button>
          {dirty && (
            <Button
              kind="secondary"
              type="button"
              onClick={() => {
                setValues(valuesOf(saved));
                setShowOrigins(false);
              }}
            >
              {t("media.discard")}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
