import { useEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import type { EditError } from "../lib/media.ts";
import { messageFor } from "../lib/outcome.ts";
import {
  CATEGORIES,
  COVER_MIN,
  SITE_AUTHOR_MAX,
  SITE_DESCRIPTION_MAX,
  SITE_TITLE_MAX,
  coverInfo,
  coverWarning,
  validateSite,
  type SiteField,
  type SiteSettings,
} from "../lib/share.ts";
import { Button, Icon, Notice, SwitchRow, TextField } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  initial: SiteSettings;
};

const COVER_MAX = 20 * 1024 * 1024; // wie COVER_MAX_BYTES der API

type Values = {
  title: string;
  description: string;
  language: "de" | "en";
  author: string;
  category: string;
  explicit: boolean;
};
const valuesOf = (s: SiteSettings): Values => ({
  title: s.title,
  description: s.description,
  language: s.language,
  author: s.author ?? "",
  category: s.category ?? "",
  explicit: s.explicit,
});

export default function PodcastSettings({ locale, csrf, initial }: Props) {
  const t = createT(locale);
  const [saved, setSaved] = useState(initial);
  const [values, setValues] = useState(valuesOf(initial));
  // Das Cover wirkt sofort (eigener Upload), getrennt vom Speichern der Felder.
  const [cover, setCover] = useState(coverInfo(initial));
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverMsg, setCoverMsg] = useState<{ kind: "success" | "danger"; text: string } | null>(
    null,
  );
  const file = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<Partial<Record<SiteField, EditError>>>({});
  const [summary, setSummary] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [focusId, setFocusId] = useState<{ id: string } | null>(null);

  const dirty = JSON.stringify(values) !== JSON.stringify(valuesOf(saved));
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

  function change(patch: Partial<Values>) {
    const next = { ...values, ...patch };
    setValues(next);
    setDone(false);
    // Fehler verschwinden beim Korrigieren, neue entstehen erst beim Verlassen des Feldes (blur)
    const fresh = validateSite(next);
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => fresh[k as SiteField])));
    setSummary((s) => s.filter((k) => fresh[k as SiteField]));
  }
  const blur = (f: SiteField) => () => setErrors((e) => ({ ...e, [f]: validateSite(values)[f] }));

  async function uploadCover(f: File) {
    if (f.size > COVER_MAX) return setCoverMsg({ kind: "danger", text: t("share.coverTooBig") });
    setCoverBusy(true);
    setCoverMsg(null);
    try {
      const res = await fetch("/api/settings/podcast-cover", {
        method: "POST",
        credentials: "same-origin",
        headers: { "x-csrf-token": csrf, "content-type": f.type || "application/octet-stream" },
        body: f,
      });
      if (res.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
      const data = (await res.json().catch(() => ({}))) as SiteSettings;
      if (res.status !== 200 || !data.coverUrl)
        return setCoverMsg({
          kind: "danger",
          text: t(res.status === 413 ? "share.coverTooBig" : "share.coverError"),
        });
      setCover(coverInfo(data));
      setCoverMsg({ kind: "success", text: t("share.coverSaved") });
    } catch {
      setCoverMsg({ kind: "danger", text: t("errors.network") });
    } finally {
      setCoverBusy(false);
      if (file.current) file.current.value = "";
    }
  }

  async function removeCover() {
    setCoverBusy(true);
    setCoverMsg(null);
    const r = await post("/api/settings/podcast-cover", undefined, csrf, "DELETE");
    setCoverBusy(false);
    if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
    if (r.status !== 200) return setCoverMsg({ kind: "danger", text: messageFor(t, r) });
    setCover(null);
    setCoverMsg({ kind: "success", text: t("share.coverRemoved") });
    setFocusId({ id: "cover-btn" });
  }

  async function submit(e: React.SubmitEvent) {
    e.preventDefault();
    if (saving) return;
    setSaveFailed(false);
    const found = validateSite(values);
    setErrors(found);
    const ids = (["title", "description", "author"] as const).filter((f) => found[f]);
    setSummary(ids);
    if (ids.length) return void document.getElementById(ids[0]!)?.focus();
    setSaving(true);
    // PUT ersetzt alles: die Einbettungs-Felder (Seite "Teilen") gehen unverändert mit
    const r = await post<SiteSettings>(
      "/api/settings/site",
      {
        embedPolicy: saved.embedPolicy,
        embedOrigins: saved.embedOrigins,
        title: values.title,
        description: values.description,
        language: values.language,
        author: values.author.trim() || null,
        category: values.category || null,
        explicit: values.explicit,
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

  const allProblems = (["title", "description", "author"] as const).flatMap((f) =>
    errors[f] ? [[f, t(errors[f].key, errors[f].params)] as const] : [],
  );
  const fieldLabel: Record<string, string> = {
    title: t("share.fieldTitle"),
    description: t("share.fieldDescription"),
    author: t("share.fieldAuthor"),
  };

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

        <section aria-labelledby="show-title" className="panel stack4">
          <div>
            <h2 className="panel-h" id="show-title">
              {t("share.showTitle")}
            </h2>
            <p className="help">{t("share.showIntro")}</p>
          </div>
          <div className="show-cols">
            <div className="stack4">
              <div>
                <h3 className="grp-t" id="cover-title">
                  {t("share.coverTitle")}
                </h3>
                <p className="help">{t("share.coverHelp", { min: COVER_MIN })}</p>
              </div>
              <div className="cover-big">
                {cover ? <img src={cover.url} alt="" /> : <span>{t("share.coverNone")}</span>}
              </div>
              <div className="cover-side">
                <input
                  ref={file}
                  type="file"
                  className="visually-hidden"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic"
                  tabIndex={-1}
                  aria-label={t("share.coverChoose")}
                  onChange={(e) => e.target.files?.[0] && void uploadCover(e.target.files[0])}
                />
                <button
                  id="cover-btn"
                  type="button"
                  className="btn btn-secondary"
                  aria-busy={coverBusy || undefined}
                  onClick={() => !coverBusy && file.current?.click()}
                >
                  <Icon name="photoUp" size={20} />
                  {coverBusy
                    ? t("share.coverUploading")
                    : cover
                      ? t("share.coverChange")
                      : t("share.coverChoose")}
                </button>
                {cover && (
                  <button
                    type="button"
                    className="link-btn"
                    aria-disabled={coverBusy || undefined}
                    onClick={() => !coverBusy && void removeCover()}
                  >
                    {t("share.coverRemove")}
                  </button>
                )}
              </div>
              <div aria-live="polite">
                {coverMsg && <Notice kind={coverMsg.kind}>{coverMsg.text}</Notice>}
              </div>
              {warn && (
                <div role="status">
                  <Notice kind="warning">{t(warn, { min: COVER_MIN })}</Notice>
                </div>
              )}
            </div>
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
          </div>
        </section>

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
                setErrors({});
                setSummary([]);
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
