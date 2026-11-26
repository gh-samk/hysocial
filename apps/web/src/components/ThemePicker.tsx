import { useEffect, useId, useState } from "react";
import { locales } from "@hysocial/i18n";
import { THEMES, type Theme } from "../lib/settings.ts";
import { Icon, type T } from "./ui.tsx";

type Props = {
  t: T;
  value: Theme;
  onChange: (value: Theme) => void;
  readOnly?: boolean;
  name: string;
};

const MODES = [
  ["system", "app.themeSystem", "desktop"],
  ["light", "app.themeLight", "sun"],
  ["dark", "app.themeDark", "moon"],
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
/** Sprachnamen stehen in der eigenen Sprache, unabhängig von der Oberflächensprache. */
const AUTONYM = { de: "Deutsch", en: "English" } as const;

/** Farbwelt der Instanz (gespeichert, gilt für alle Besucher): drei Karten mit Farbstreifen aus den Tokens der jeweiligen Farbwelt. */
export default function ThemePicker({ t, value, onChange, readOnly, name }: Props) {
  const uid = useId();
  return (
    <section className="panel stack4" aria-labelledby={`${uid}-title`}>
      <div>
        <h2 className="panel-h" id={`${uid}-title`}>
          {t("theme.skinLegend")}
        </h2>
        <p className="help">{t("theme.skinHelp")}</p>
      </div>
      <div className="skins" role="radiogroup" aria-labelledby={`${uid}-title`}>
        {THEMES.map((s) => (
          <label key={s} className="skin" aria-disabled={readOnly || undefined}>
            <input
              type="radio"
              name={name}
              value={s}
              checked={value === s}
              disabled={readOnly}
              aria-describedby={`${uid}-${s}-help`}
              onChange={() => onChange(s)}
            />
            <span className="sw" data-skin={s} aria-hidden="true">
              <i style={{ background: "var(--bg)" }} />
              <i style={{ background: "var(--surface)" }} />
              <i style={{ background: "var(--accent)" }} />
              <i style={{ background: "var(--text)" }} />
            </span>
            <b>
              {value === s && <Icon name="circleCheck" size={16} />}
              {t(NAME[s])}
            </b>
            <span id={`${uid}-${s}-help`} className="help">
              {t(HELP[s])}
            </span>
          </label>
        ))}
      </div>
    </section>
  );
}

/**
 * "Dieser Browser": Sprache und Hell/Dunkel/System. Die Wahl speichern Base.astro (data-lang, data-theme-set) im
 * Browser; hier steht sie als einziger Ort, an dem die Inhaberin sie einstellt.
 */
export function BrowserPrefs({ t, locale }: { t: T; locale: string }) {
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
    <section className="panel stack4" aria-labelledby="h-browser">
      <div>
        <h2 className="panel-h" id="h-browser">
          {t("settings.browserTitle")}
        </h2>
        <p className="help">{t("settings.browserHelp")}</p>
      </div>
      <div className="setbox">
        <div className="setrow">
          <span id="browser-lang">{t("app.language")}</span>
          <div className="segment" role="group" aria-labelledby="browser-lang">
            {locales.map((l) => (
              <a
                key={l}
                href={`/admin/settings?tab=look&lang=${l}`}
                hrefLang={l}
                lang={l}
                data-lang={l}
                aria-current={l === locale ? "true" : undefined}
              >
                {AUTONYM[l]}
              </a>
            ))}
          </div>
        </div>
        <div className="setrow">
          <span id="browser-mode">{t("theme.modeLegend")}</span>
          <div className="segment" role="group" aria-labelledby="browser-mode">
            {MODES.map(([id, key, icon]) => (
              <button
                key={id}
                type="button"
                data-theme-set={id}
                aria-pressed={mode === id}
                aria-label={t(key)}
                data-tip={t(key)}
                onClick={() => setMode(id)}
              >
                <Icon name={icon} size={24} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
