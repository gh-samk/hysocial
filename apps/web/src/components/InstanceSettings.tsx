import { useEffect, useRef, useState } from "react";
import { createT, type Key, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { classify, messageFor } from "../lib/outcome.ts";
import type { EditError } from "../lib/media.ts";
import {
  BIO_MAX,
  bioLength,
  LINKS_MAX,
  LINK_LABEL_MAX,
  NAME_MAX,
  TYPE_SWITCHES,
  fromSite,
  isLastType,
  linkKind,
  profileInvalid,
  sitePatch,
  validateName,
  type InstanceValues,
  type SiteDto,
} from "../lib/settings.ts";
import ThemePicker, { BrowserPrefs } from "./ThemePicker.tsx";
import { Button, Field, Icon, Notice, SwitchRow, TextField, type IconName, type T } from "./ui.tsx";

export type SettingsTab = "profile" | "look" | "content";
type Props = {
  locale: Locale;
  csrf: string;
  profile: InstanceValues;
  avatarUrl: string | null;
  /** Anzeigename für die Initialen, solange es kein Profilbild gibt. */
  name: string;
  /** Welcher der drei Bereiche gerade offen ist; die anderen bleiben im DOM, damit Eingaben nicht verloren gehen. */
  tab: SettingsTab;
  /** false, solange ein Bereich außerhalb des Formulars (Konto, KI-Zugang) offen ist: dann steht auch "Speichern" nicht da. */
  visible: boolean;
};

type Kind = NonNullable<ReturnType<typeof linkKind>>;
const KIND_KEY: Record<Kind, Key> = {
  web: "profile.linkKindWeb",
  mail: "profile.linkKindMail",
  phone: "profile.linkKindPhone",
  messenger: "profile.linkKindMessenger",
};
const URL_KEY: Record<Kind, Key> = {
  web: "profile.linkUrl",
  mail: "profile.linkUrlMail",
  phone: "profile.linkUrlPhone",
  messenger: "profile.linkUrlMessenger",
};
const KIND_ICON: Record<Kind, IconName> = {
  web: "world",
  mail: "mail",
  phone: "phone",
  messenger: "messages",
};

const AVATAR_MAX = 8 * 1024 * 1024; // wie AVATAR_MAX_BYTES der API
const pathOf = (url: string) => {
  const u = new URL(url, location.href);
  return u.pathname + u.search; // gleicher Ursprung, auch hinter anderen Hostnamen
};

/** Profilbild: Vorschau rund, Hochladen per rohem Body, Entfernen. Wirkt sofort, getrennt vom Speichern der Felder. */
function AvatarEditor({
  t,
  csrf,
  initial,
  name,
}: {
  t: T;
  csrf: string;
  initial: string | null;
  name: string;
}) {
  const [url, setUrl] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "success" | "danger"; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  /** Kopf, Konto-Menü und Co. zeigen dasselbe Bild: sofort mitziehen, ohne Neuladen. */
  const refresh = (next: string | null) => {
    setUrl(next);
    document.querySelectorAll<HTMLImageElement>("img.avatar").forEach((img) => {
      if (next && !img.closest(".avatar-edit")) img.src = next;
    });
  };

  async function upload(f: File) {
    if (f.size > AVATAR_MAX) return setMsg({ kind: "danger", text: t("profile.avatarTooBig") });
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/settings/avatar", {
        method: "POST",
        credentials: "same-origin",
        headers: { "x-csrf-token": csrf, "content-type": f.type || "application/octet-stream" },
        body: f,
      });
      if (res.status === 401) return location.assign(`/login?status=expired`);
      const data = (await res.json().catch(() => ({}))) as { avatarUrl?: string | null };
      if (res.status !== 200 || !data.avatarUrl)
        return setMsg({
          kind: "danger",
          text: t(res.status === 413 ? "profile.avatarTooBig" : "profile.avatarError"),
        });
      refresh(pathOf(data.avatarUrl));
      setMsg({ kind: "success", text: t("profile.avatarSaved") });
    } catch {
      setMsg({ kind: "danger", text: t("errors.network") });
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }

  async function remove() {
    setBusy(true);
    setMsg(null);
    const r = await post("/api/settings/avatar", undefined, csrf, "DELETE");
    setBusy(false);
    if (r.status === 401) return location.assign(`/login?status=expired`);
    if (r.status !== 200) return setMsg({ kind: "danger", text: messageFor(t, r) });
    refresh(null);
    setMsg({ kind: "success", text: t("profile.avatarRemoved") });
  }

  return (
    <div className="avatar-edit" aria-busy={busy || undefined}>
      {url ? (
        <img className="avatar avatar-xl" src={url} alt={t("profile.avatarAlt")} />
      ) : (
        <span
          className="avatar avatar-xl avatar-initial"
          aria-hidden="true"
          data-i={[...name][0]?.toUpperCase()}
        />
      )}
      <div className="avatar-side">
        <p className="help">{t("profile.avatarHelp")}</p>
        <div className="actions">
          <input
            ref={file}
            id="avatar-file"
            type="file"
            className="visually-hidden"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic"
            tabIndex={-1}
            aria-label={t("profile.avatarUpload")}
            onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])}
          />
          <button
            type="button"
            className="btn btn-secondary"
            aria-busy={busy || undefined}
            onClick={() => !busy && file.current?.click()}
          >
            <Icon name="photoUp" size={20} />
            {busy
              ? t("profile.avatarUploading")
              : t(url ? "profile.avatarChange" : "profile.avatarUpload")}
          </button>
          {url && (
            <button
              type="button"
              className="btn btn-secondary"
              aria-disabled={busy || undefined}
              onClick={() => !busy && void remove()}
            >
              <Icon name="trash" size={20} />
              {t("profile.avatarRemove")}
            </button>
          )}
        </div>
        <div aria-live="polite">{msg && <Notice kind={msg.kind}>{msg.text}</Notice>}</div>
      </div>
    </div>
  );
}

export default function InstanceSettings({
  locale,
  csrf,
  profile,
  avatarUrl,
  name,
  tab,
  visible,
}: Props) {
  const t = createT(locale);
  const [saved, setSaved] = useState(profile);
  const [values, setValues] = useState(profile);
  const [nameError, setNameError] = useState<EditError | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [tried, setTried] = useState(false); // Sammelhinweis erst nach dem ersten Speichern-Versuch
  const dirty = Object.keys(sitePatch(saved, values)).length > 0;

  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => e.preventDefault(); // der Browser zeigt seinen eigenen Text
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);

  const change = (patch: Partial<InstanceValues>) => {
    const next = { ...values, ...patch };
    setValues(next);
    setDone(false);
    if (nameError && !validateName(next.title)) setNameError(null); // Fehler verschwindet beim Korrigieren
  };
  const setLink = (i: number, patch: Partial<InstanceValues["links"][number]>) =>
    change({ links: values.links.map((l, j) => (j === i ? { ...l, ...patch } : l)) });

  async function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    if (saving) return;
    setTried(true);
    const invalid = validateName(values.title);
    setNameError(invalid);
    if (invalid || profileInvalid(values)) return; // die Fehler stehen an den Feldern (auch in einem anderen Bereich)
    const patch = sitePatch(saved, values);
    if (!Object.keys(patch).length) return;
    setSaving(true);
    setFailed(null);
    const r = await post<SiteDto>("/api/settings/site", patch, csrf, "PATCH");
    setSaving(false);
    if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
    if (r.status !== 200)
      return setFailed(
        ["limited", "network", "csrf"].includes(classify(r))
          ? messageFor(t, r)
          : t("account.instanceError"),
      );
    const next = fromSite(r.data);
    setSaved(next);
    setValues(next);
    setTried(false);
    setDone(true);
    document.documentElement.dataset.skin = next.theme; // gilt sofort, ohne Neuladen
  }

  const bioLong = bioLength(values.bio) > BIO_MAX;
  const show = (id: SettingsTab) => tab === id;

  return (
    <form className="instance-form" onSubmit={submit} noValidate hidden={!visible}>
      {show("profile") && (
        <div id="panel-profile">
          <div className="stack4">
            <section className="panel stack4" aria-labelledby="h-avatar">
              <h2 className="panel-h" id="h-avatar">
                {t("profile.avatarTitle")}
              </h2>
              <AvatarEditor t={t} csrf={csrf} initial={avatarUrl} name={name} />
            </section>
            <section className="panel stack4" aria-labelledby="h-profile">
              <h2 className="panel-h" id="h-profile">
                {t("profile.title")}
              </h2>
              <p className="help">{t("account.instanceIntro")}</p>
              <div className="cols2">
                <TextField
                  t={t}
                  id="instance-name"
                  label={t("account.fieldName")}
                  required
                  value={values.title}
                  max={NAME_MAX}
                  help={t("account.fieldNameHelp", { max: NAME_MAX })}
                  readOnly={saving}
                  error={nameError ?? undefined}
                  onChange={(title) => change({ title })}
                  onBlur={() => setNameError(validateName(values.title))}
                />
                <div className="field">
                  <label htmlFor="instance-language">{t("account.fieldLanguage")}</label>
                  <select
                    id="instance-language"
                    className="input"
                    aria-describedby="instance-language-help"
                    value={values.language}
                    disabled={saving}
                    onChange={(e) => change({ language: e.target.value === "en" ? "en" : "de" })}
                  >
                    <option value="de">{t("share.langDe")}</option>
                    <option value="en">{t("share.langEn")}</option>
                  </select>
                  <p id="instance-language-help" className="help">
                    {t("account.fieldLanguageHelp")}
                  </p>
                </div>
              </div>
              <TextField
                t={t}
                id="profile-bio"
                label={t("profile.bio")}
                value={values.bio}
                max={BIO_MAX}
                rows={4}
                help={t("profile.bioHelp")}
                count={t("profile.bioCount", { n: bioLength(values.bio), max: BIO_MAX })}
                readOnly={saving}
                error={bioLong ? { key: "profile.bioLong", params: { max: BIO_MAX } } : undefined}
                onChange={(bio) => change({ bio })}
              />
              <h3 className="grp-t">{t("profile.links")}</h3>
              <p className="help">{t("profile.linksHelp")}</p>
              {values.links.map((l, i) => {
                const kind = linkKind(l.url);
                const badUrl = l.url.trim() !== "" && kind === null;
                return (
                  <div className="linkrow-edit" key={i}>
                    <span className="link-kind" title={kind ? t(KIND_KEY[kind]) : undefined}>
                      <Icon name={kind ? KIND_ICON[kind] : "link"} size={24} />
                      <span className="visually-hidden">{kind ? t(KIND_KEY[kind]) : ""}</span>
                    </span>
                    <Field
                      t={t}
                      id={`link-url-${i}`}
                      label={t(kind ? URL_KEY[kind] : "profile.linkUrlAny")}
                      value={l.url}
                      inputMode="text"
                      readOnly={saving}
                      error={badUrl ? "profile.linkInvalid" : undefined}
                      onChange={(url) => setLink(i, { url })}
                    />
                    <TextField
                      t={t}
                      id={`link-label-${i}`}
                      label={t("profile.linkLabel", { n: i + 1 })}
                      value={l.label}
                      max={LINK_LABEL_MAX}
                      help={t("profile.linkLabelHelp", { max: LINK_LABEL_MAX })}
                      readOnly={saving}
                      error={
                        [...l.label].length > LINK_LABEL_MAX
                          ? { key: "profile.linkLabelLong", params: { max: LINK_LABEL_MAX } }
                          : undefined
                      }
                      onChange={(label) => setLink(i, { label })}
                    />
                    <button
                      type="button"
                      className="iconbtn danger"
                      aria-label={t("profile.linkRemove", { n: i + 1 })}
                      data-tip={t("profile.linkRemove", { n: i + 1 })}
                      onClick={() => change({ links: values.links.filter((_, j) => j !== i) })}
                    >
                      <Icon name="trash" size={24} />
                    </button>
                  </div>
                );
              })}
              {values.links.length < LINKS_MAX ? (
                <div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => change({ links: [...values.links, { url: "", label: "" }] })}
                  >
                    <Icon name="add" size={20} />
                    {t("profile.linkAdd")}
                  </button>
                </div>
              ) : (
                <p className="help">{t("profile.linksMax", { max: LINKS_MAX })}</p>
              )}
            </section>
          </div>
        </div>
      )}

      {!show("profile") && (
        <>
          <div role="tabpanel" id="panel-look" aria-labelledby="tab-look" hidden={!show("look")}>
            <div className="stack4">
              <ThemePicker
                t={t}
                name="theme"
                value={values.theme}
                readOnly={saving}
                onChange={(theme) => change({ theme })}
              />
              <BrowserPrefs t={t} locale={locale} />
            </div>
          </div>

          <div
            role="tabpanel"
            id="panel-content"
            aria-labelledby="tab-content"
            hidden={!show("content")}
          >
            <div className="stack4">
              <section className="panel stack4" aria-labelledby="h-types">
                <div>
                  <h2 className="panel-h" id="h-types">
                    {t("types.groupTitle")}
                  </h2>
                  <p className="help">{t("types.groupHelp")}</p>
                </div>
                <div className="setbox" role="group" aria-labelledby="h-types">
                  {TYPE_SWITCHES.map(([key, icon, label, help]) => {
                    const last = isLastType(values, key);
                    return (
                      <SwitchRow
                        key={key}
                        id={`ty-${key}`}
                        icon={icon}
                        label={t(label)}
                        help={t(help)}
                        note={last ? t("types.lastHint") : undefined}
                        checked={values[key]}
                        disabled={saving || last}
                        onChange={(on) => change({ [key]: on })}
                      />
                    );
                  })}
                </div>
                <p className="help">{t("types.offHint")}</p>
              </section>
              <section className="panel stack4" aria-labelledby="h-play">
                <h2 className="panel-h" id="h-play">
                  {t("types.groupPlayback")}
                </h2>
                <div className="setbox">
                  <SwitchRow
                    id="autoplay"
                    icon="play"
                    label={t("prefs.autoplayLabel")}
                    help={t("prefs.autoplayHelp")}
                    checked={values.autoplay}
                    disabled={saving}
                    onChange={(autoplay) => change({ autoplay })}
                  />
                </div>
              </section>
              <section className="panel stack4" aria-labelledby="h-stat">
                <h2 className="panel-h" id="h-stat">
                  {t("types.groupStats")}
                </h2>
                <div className="setbox" id="stats-switch">
                  <SwitchRow
                    id="stats"
                    icon="stats"
                    label={t("account.statsLabel")}
                    help={t("account.statsHelp")}
                    checked={values.statsEnabled}
                    disabled={saving}
                    onChange={(statsEnabled) => change({ statsEnabled })}
                  />
                </div>
              </section>
            </div>
          </div>
        </>
      )}

      <div className="save-bar" aria-live="polite">
        {dirty && <p className="help">{t("media.unsaved")}</p>}
        {done && <Notice kind="success">{t("account.instanceSaved")}</Notice>}
        {failed && <Notice kind="danger">{failed}</Notice>}
        {tried && (validateName(values.title) || profileInvalid(values)) && (
          <Notice kind="danger">{t("errors.summary", { count: 1 })}</Notice>
        )}
      </div>
      <div className="actions">
        <Button type="submit" busy={saving} busyLabel={t("account.instanceSaving")}>
          {t("account.instanceSave")}
        </Button>
        {dirty && (
          <Button
            kind="secondary"
            type="button"
            onClick={() => {
              setValues(saved);
              setNameError(null);
              setTried(false);
            }}
          >
            {t("media.discard")}
          </Button>
        )}
      </div>
    </form>
  );
}
