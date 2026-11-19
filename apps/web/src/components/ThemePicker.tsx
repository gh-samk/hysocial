import { useEffect, useId, useState } from "react";
import { THEMES, type Theme } from "../lib/settings.ts";
import type { T } from "./ui.tsx";

type Props = {
  t: T;
  value: Theme;
  onChange: (value: Theme) => void;
  readOnly?: boolean;
  name: string;
};

const MODES = [
  ["system", "app.themeSystem"],
  ["light", "app.themeLight"],
  ["dark", "app.themeDark"],
] as const;
const HELP = {
  standard: "theme.standardHelp",
  warm: "theme.warmHelp",
  kontrast: "theme.kontrastHelp",
} as const;
const NAME = {
  standard: "theme.standard",
  warm: "theme.warm",
  kontrast: "theme.kontrast",
} as const;

/** Farbwelt der Instanz (gespeichert) und Hell/Dunkel/System (nur dieser Browser, Logik und Speicher wie Switchers/Base.astro). */
export default function ThemePicker({ t, value, onChange, readOnly, name }: Props) {
  const uid = useId();
  const [mode, setMode] = useState<string>("system");
  // Nach dem Hydrieren aus dem Speicher lesen: der Server kennt die Wahl des Browsers nicht.
  useEffect(() => {
    try {
      setMode(localStorage.getItem("theme") ?? "system");
    } catch {
      // Speicher gesperrt: bleibt "System"
    }
  }, []);

  return (
    <section className="theme-picker" aria-labelledby={`${uid}-title`}>
      <h3 id={`${uid}-title`}>{t("theme.title")}</h3>
      <fieldset className="theme-skins">
        <legend>{t("theme.skinLegend")}</legend>
        <p className="help" id={`${uid}-skin-help`}>
          {t("theme.skinHelp")}
        </p>
        <div className="theme-grid">
          {THEMES.map((s) => (
            <label key={s} className="radio-card theme-card" aria-disabled={readOnly || undefined}>
              <span className="skin-preview" data-skin={s} aria-hidden="true">
                <span className="skin-card">
                  <span className="skin-sample">{t("theme.sample")}</span>
                  <span className="skin-muted">{t(NAME[s])}</span>
                  <span className="skin-accent" />
                </span>
              </span>
              <span className="theme-row">
                <input
                  type="radio"
                  name={name}
                  value={s}
                  checked={value === s}
                  disabled={readOnly}
                  aria-describedby={`${uid}-${s}-help`}
                  onChange={() => onChange(s)}
                />
                <span>
                  <strong>{t(NAME[s])}</strong>
                  <span id={`${uid}-${s}-help`} className="help">
                    {t(HELP[s])}
                  </span>
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div role="group" aria-labelledby={`${uid}-mode`} className="theme-mode">
        <p id={`${uid}-mode`} className="theme-legend">
          {t("theme.modeLegend")}
        </p>
        <p className="help">{t("theme.modeHelp")}</p>
        <div className="switch">
          {MODES.map(([id, key]) => (
            <button
              key={id}
              type="button"
              data-theme-set={id}
              aria-pressed={mode === id}
              onClick={() => setMode(id)}
            >
              {t(key)}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
