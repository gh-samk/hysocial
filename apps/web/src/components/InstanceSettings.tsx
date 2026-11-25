import { useEffect, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { classify, messageFor } from "../lib/outcome.ts";
import type { EditError } from "../lib/media.ts";
import {
  NAME_MAX,
  parseTheme,
  sitePatch,
  validateName,
  type InstanceValues,
} from "../lib/settings.ts";
import ThemePicker from "./ThemePicker.tsx";
import { Button, Notice, TextField } from "./ui.tsx";

type Props = { locale: Locale; csrf: string; profile: InstanceValues };

export default function InstanceSettings({ locale, csrf, profile }: Props) {
  const t = createT(locale);
  const [saved, setSaved] = useState(profile);
  const [values, setValues] = useState(profile);
  const [nameError, setNameError] = useState<EditError | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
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

  async function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    if (saving) return;
    const invalid = validateName(values.title);
    setNameError(invalid);
    if (invalid) return void document.getElementById("instance-name")?.focus();
    const patch = sitePatch(saved, values);
    if (!Object.keys(patch).length) return;
    setSaving(true);
    setFailed(null);
    const r = await post<InstanceValues>("/api/settings/site", patch, csrf, "PATCH");
    setSaving(false);
    if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
    if (r.status !== 200)
      return setFailed(
        ["limited", "network", "csrf"].includes(classify(r))
          ? messageFor(t, r)
          : t("account.instanceError"),
      );
    const next: InstanceValues = {
      title: r.data.title,
      language: r.data.language,
      theme: parseTheme(r.data.theme) ?? "standard",
      statsEnabled: r.data.statsEnabled,
      notesEnabled: r.data.notesEnabled,
      autoplay: r.data.autoplay,
    };
    setSaved(next);
    setValues(next);
    setDone(true);
    document.documentElement.dataset.skin = next.theme; // gilt sofort, ohne Neuladen
  }

  return (
    <form className="instance-form" onSubmit={submit} noValidate>
      <p className="help">{t("account.instanceIntro")}</p>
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
      <ThemePicker
        t={t}
        name="theme"
        value={values.theme}
        readOnly={saving}
        onChange={(theme) => change({ theme })}
      />
      <div className="stats-row">
        <label className="check" id="stats-switch">
          <input
            type="checkbox"
            checked={values.statsEnabled}
            disabled={saving}
            aria-describedby="stats-help"
            onChange={(e) => change({ statsEnabled: e.target.checked })}
          />
          <span>{t("account.statsLabel")}</span>
        </label>
        <p id="stats-help" className="help">
          {t("account.statsHelp")}
        </p>
      </div>
      <fieldset className="prefs">
        <legend>{t("prefs.title")}</legend>
        {(
          [
            ["notesEnabled", "notes", "prefs.notesLabel", "prefs.notesHelp"],
            ["autoplay", "autoplay", "prefs.autoplayLabel", "prefs.autoplayHelp"],
          ] as const
        ).map(([key, id, label, help]) => (
          <div className="stats-row" key={key}>
            <label className="check" id={`${id}-switch`}>
              <input
                type="checkbox"
                checked={values[key]}
                disabled={saving}
                aria-describedby={`${id}-help`}
                onChange={(e) => change({ [key]: e.target.checked })}
              />
              <span>{t(label)}</span>
            </label>
            <p id={`${id}-help`} className="help">
              {t(help)}
            </p>
          </div>
        ))}
      </fieldset>
      {dirty && <p className="help">{t("media.unsaved")}</p>}
      {done && <Notice kind="success">{t("account.instanceSaved")}</Notice>}
      {failed && <Notice kind="danger">{failed}</Notice>}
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
            }}
          >
            {t("media.discard")}
          </Button>
        )}
      </div>
    </form>
  );
}
