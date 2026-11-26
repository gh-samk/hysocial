import { useEffect, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { parseOrigins } from "../lib/collections.ts";
import type { EditError, MediaItem } from "../lib/media.ts";
import {
  CATEGORIES,
  COVER_MIN,
  EMBED_POLICIES,
  FEEDS,
  FEED_MAX,
  SITE_AUTHOR_MAX,
  SITE_DESCRIPTION_MAX,
  SITE_TITLE_MAX,
  coverInfo,
  coverWarning,
  policyKeys,
  policyTightened,
  validateSite,
  type CoverInfo,
  type SiteField,
  type SiteSettings,
} from "../lib/share.ts";
import CopyField from "./CopyField.tsx";
import MediaPicker from "./MediaPicker.tsx";
import { Button, Icon, Notice, SwitchRow, TextField } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  initial: SiteSettings;
  /** Zustand des Cover-Mediums (aus GET /api/media/:id); null ohne Cover. */
  cover: CoverInfo | null;
  /** Ursprung ohne Pfad (APP_URL): die Feed-Adressen sind absolut. */
  origin: string;
};

type Values = {
  title: string;
  description: string;
  language: "de" | "en";
  author: string;
  category: string;
  explicit: boolean;
  embedPolicy: SiteSettings["embedPolicy"];
  origins: string;
};
const valuesOf = (s: SiteSettings): Values => ({
  title: s.title,
  description: s.description,
  language: s.language,
  author: s.author ?? "",
  category: s.category ?? "",
  explicit: s.explicit,
  embedPolicy: s.embedPolicy,
  origins: s.embedOrigins.join("\n"),
});

const POLICY_ICON = { any: "world", list: "stack", off: "circleX" } as const;

export default function ShareSettings({ locale, csrf, initial, cover: firstCover, origin }: Props) {
  const t = createT(locale);
  const [saved, setSaved] = useState(initial);
  const [values, setValues] = useState(valuesOf(initial));
  const [cover, setCover] = useState(firstCover);
  const [savedCover, setSavedCover] = useState(firstCover);
  const [errors, setErrors] = useState<Partial<Record<SiteField, EditError>>>({});
  const [showOrigins, setShowOrigins] = useState(false);
  const [summary, setSummary] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [focusId, setFocusId] = useState<{ id: string } | null>(null);

  const dirty =
    JSON.stringify(values) !== JSON.stringify(valuesOf(saved)) ||
    (cover?.mediaId ?? null) !== saved.coverMediaId;
  const originCheck = parseOrigins(values.origins);
  const listEmpty =
    values.embedPolicy === "list" &&
    originCheck.origins.length === 0 &&
    originCheck.errors.length === 0;
  const originProblems = values.embedPolicy === "list" ? originCheck.errors : [];
  const warn = coverWarning(cover);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault(); // der Browser zeigt seinen eigenen Text
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);
  useEffect(() => {
    if (focusId) document.getElementById(focusId.id)?.focus();
  }, [focusId]);

  const textErrors = (v: Values) => validateSite(v);
  function change(patch: Partial<Values>) {
    const next = { ...values, ...patch };
    setValues(next);
    setDone(false);
    // Fehler verschwinden beim Korrigieren, neue entstehen erst beim Verlassen des Feldes (blur)
    const fresh = textErrors(next);
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => fresh[k as SiteField])));
    setSummary((s) => s.filter((k) => k === "origins" || fresh[k as SiteField]));
  }
  const blur = (f: SiteField) => () => setErrors((e) => ({ ...e, [f]: textErrors(values)[f] }));

  async function pickCover(items: MediaItem[]) {
    setPickerOpen(false);
    const r = await post<Parameters<typeof coverInfo>[0]>(
      `/api/media/${items[0]!.id}`,
      undefined,
      undefined,
      "GET",
    );
    if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
    if (r.status !== 200) return setCoverFailed(true);
    setCoverFailed(false);
    setCover(coverInfo(r.data));
    setDone(false);
    setFocusId({ id: "cover-btn" });
  }

  const originMessages = () => [
    ...originProblems.map((o) => t(o.key, { line: o.line, value: o.value })),
    ...(listEmpty ? [t("share.originEmptyList")] : []),
  ];

  async function submit(e: React.SubmitEvent) {
    e.preventDefault();
    if (saving) return;
    setSaveFailed(false);
    const found = textErrors(values);
    setErrors(found);
    setShowOrigins(true);
    const ids = [
      ...(["title", "description", "author"] as const).filter((f) => found[f]),
      ...(originMessages().length ? ["origins"] : []),
    ];
    setSummary(ids);
    if (ids.length) return void document.getElementById(ids[0]!)?.focus();
    setSaving(true);
    const r = await post<SiteSettings>(
      "/api/settings/site",
      {
        title: values.title,
        description: values.description,
        language: values.language,
        author: values.author.trim() || null,
        category: values.category || null,
        explicit: values.explicit,
        coverMediaId: cover?.mediaId ?? null,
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
    setSavedCover(cover);
    setValues(valuesOf(r.data));
    setDone(true);
  }

  const allProblems = [
    ...(["title", "description", "author"] as const).flatMap((f) =>
      errors[f] ? [[f, t(errors[f].key, errors[f].params)] as const] : [],
    ),
    ...(showOrigins && originMessages().length ? [["origins", originMessages()[0]!] as const] : []),
  ];
  const fieldLabel: Record<string, string> = {
    title: t("share.fieldTitle"),
    description: t("share.fieldDescription"),
    author: t("share.fieldAuthor"),
    origins: t("share.originsLabel"),
  };
  const policy = values.embedPolicy;

  return (
    <div className="share-settings">
      <form onSubmit={submit} noValidate>
        {summary.length > 1 && allProblems.length > 1 && (
          <Notice kind="danger">
            <p>{t("errors.summary", { count: allProblems.length })}</p>
            <ul>
              {allProblems.map(([id, text]) => (
                <li key={id}>
                  <a href={`#${id}`}>{`${fieldLabel[id]}: ${text}`}</a>
                </li>
              ))}
            </ul>
          </Notice>
        )}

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

          <section aria-labelledby="show-title" className="panel s12 stack4">
            <div>
              <h2 className="panel-h" id="show-title">
                {t("share.showTitle")}
              </h2>
              <p className="help">{t("share.showIntro")}</p>
            </div>
            <div className="cols2">
              <div className="stack4">
                <TextField
                  t={t}
                  id="title"
                  label={t("share.fieldTitle")}
                  required
                  value={values.title}
                  max={SITE_TITLE_MAX}
                  help={t("share.fieldTitleHelp", { max: SITE_TITLE_MAX })}
                  readOnly={saving}
                  error={errors.title}
                  onChange={(title) => change({ title })}
                  onBlur={blur("title")}
                />
                <TextField
                  t={t}
                  id="description"
                  label={t("share.fieldDescription")}
                  rows={4}
                  value={values.description}
                  max={SITE_DESCRIPTION_MAX}
                  help={t("share.fieldDescriptionHelp", { max: SITE_DESCRIPTION_MAX })}
                  readOnly={saving}
                  error={errors.description}
                  onChange={(description) => change({ description })}
                  onBlur={blur("description")}
                />
                <div className="field">
                  <label htmlFor="language">{t("share.fieldLanguage")}</label>
                  <select
                    id="language"
                    className="input"
                    value={values.language}
                    disabled={saving}
                    onChange={(e) => change({ language: e.target.value as "de" | "en" })}
                  >
                    <option value="de">{t("share.langDe")}</option>
                    <option value="en">{t("share.langEn")}</option>
                  </select>
                </div>
                <TextField
                  t={t}
                  id="author"
                  label={t("share.fieldAuthor")}
                  value={values.author}
                  max={SITE_AUTHOR_MAX}
                  help={t("share.fieldAuthorHelp")}
                  readOnly={saving}
                  error={errors.author}
                  onChange={(author) => change({ author })}
                  onBlur={blur("author")}
                />
                <div className="field">
                  <label htmlFor="category">{t("share.fieldCategory")}</label>
                  <select
                    id="category"
                    className="input"
                    aria-describedby="category-help"
                    value={values.category}
                    disabled={saving}
                    onChange={(e) => change({ category: e.target.value })}
                  >
                    <option value="">{t("share.categoryNone")}</option>
                    {CATEGORIES.map(([value, key]) => (
                      <option key={value} value={value}>
                        {t(key)}
                      </option>
                    ))}
                  </select>
                  <p id="category-help" className="help">
                    {t("share.fieldCategoryHelp")}
                  </p>
                </div>
                <div className="setbox">
                  <SwitchRow
                    id="explicit"
                    label={t("share.fieldExplicit")}
                    help={t("share.fieldExplicitHelp")}
                    checked={values.explicit}
                    disabled={saving}
                    onChange={(explicit) => change({ explicit })}
                  />
                </div>
              </div>
              <div className="stack4">
                <div>
                  <h3 className="grp-t" id="cover-title">
                    {t("share.coverTitle")}
                  </h3>
                  <p className="help">{t("share.coverHelp", { min: COVER_MIN })}</p>
                </div>
                <div className="cover-row">
                  <div className="cover-img">
                    {cover?.thumbUrl ? (
                      <img src={cover.thumbUrl} alt="" />
                    ) : (
                      <span>{!cover && t("share.coverNone")}</span>
                    )}
                  </div>
                  <div className="cover-side">
                    {cover && (
                      <>
                        <p className="help">{t("share.coverCurrent")}</p>
                        <p className={`cover-name${cover.title ? "" : " muted"}`}>
                          {cover.title || t("media.untitled")}
                        </p>
                      </>
                    )}
                    <button
                      id="cover-btn"
                      type="button"
                      className="btn btn-secondary"
                      aria-disabled={saving || undefined}
                      onClick={() => !saving && setPickerOpen(true)}
                    >
                      {cover ? t("share.coverChange") : t("share.coverChoose")}
                    </button>
                    {cover && (
                      <button
                        type="button"
                        className="link-btn"
                        aria-disabled={saving || undefined}
                        onClick={() => {
                          if (saving) return;
                          setCover(null);
                          setDone(false);
                          setFocusId({ id: "cover-btn" });
                        }}
                      >
                        {t("share.coverRemove")}
                      </button>
                    )}
                  </div>
                </div>
                {coverFailed && <Notice kind="danger">{t("admin.loadError")}</Notice>}
                {warn && (
                  <div role="status">
                    <Notice kind="warning">{t(warn, { min: COVER_MIN })}</Notice>
                  </div>
                )}
              </div>
            </div>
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
                setCover(savedCover);
                setErrors({});
                setSummary([]);
                setShowOrigins(false);
              }}
            >
              {t("media.discard")}
            </Button>
          )}
        </div>
      </form>

      <MediaPicker
        locale={locale}
        open={pickerOpen}
        mode="single"
        title={t("share.coverPickTitle")}
        query={{ types: ["image"], visibility: "public" }}
        selected={cover ? [cover.mediaId] : []}
        confirmLabel={t("share.coverPickConfirm")}
        onConfirm={pickCover}
        onCancel={() => setPickerOpen(false)}
      />
    </div>
  );
}
