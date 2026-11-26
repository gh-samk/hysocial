import { useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { typeKey, type MediaType } from "../lib/media.ts";
import { embedCode, embedSize, type EmbedPolicy, type EmbedPreset } from "../lib/share.ts";
import { Sheet } from "./Sheet.tsx";
import { Icon } from "./ui.tsx";

const SIZES = ["embed.sizeSmall", "embed.sizeMedium", "embed.sizeLarge"] as const;
const ICON = { video: "video", reel: "reel", image: "image", podcast: "podcast" } as const;

/** Einbetten: Größe, iframe-Code zum Kopieren, Vorschau im Seitenverhältnis und Hinweis. Nutzt die vorhandene /embed/<id>-Seite. */
export default function EmbedDialog({
  locale,
  origin,
  publicId,
  type,
  title,
  ratio,
  policy,
  onClose,
}: {
  locale: Locale;
  origin: string;
  publicId: string;
  type: MediaType;
  title: string;
  /** Breite durch Höhe des Bildes; nur für Bilder. */
  ratio?: number | null;
  policy: Exclude<EmbedPolicy, "off">;
  onClose: () => void;
}) {
  const t = createT(locale);
  const [preset, setPreset] = useState<EmbedPreset>(1);
  const [said, setSaid] = useState("");
  const size = embedSize(type, preset, ratio);
  const code = embedCode({
    origin,
    publicId,
    type,
    title: t("embed.frameTitle", { title }),
    size,
  });
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setSaid(t("embed.copied"));
    } catch {
      setSaid(t("shareSheet.copyFailed"));
    }
  }
  return (
    <Sheet locale={locale} title={t("embed.title")} onClose={onClose} wide>
      <div className="stack4">
        <p className="help">{t("embed.intro")}</p>
        <div className="field">
          <span className="lbl-t" id="emb-size">
            {t("embed.sizeLabel")}
          </span>
          <div className="segment" role="group" aria-labelledby="emb-size">
            {SIZES.map((k, n) => (
              <button
                key={k}
                type="button"
                aria-pressed={preset === n}
                onClick={() => setPreset(n as EmbedPreset)}
              >
                {t(k)}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="emb-code">{t("embed.codeLabel")}</label>
          <textarea
            id="emb-code"
            className="input mono"
            readOnly
            rows={4}
            value={code}
            onFocus={(e) => e.currentTarget.select()}
          />
        </div>
        <button type="button" className="btn btn-primary btn-block" onClick={() => void copy()}>
          <Icon name="copy" size={24} />
          {t("embed.copy")}
        </button>
        <p className="help" role="status">
          {said}
        </p>
        <div>
          <span className="lbl-t">{t("embed.preview")}</span>
          <div
            className="embprev"
            style={{ aspectRatio: `${size.width} / ${size.height}`, maxHeight: "14rem" }}
          >
            <Icon name={ICON[type]} size={32} />
            <span className="visually-hidden">{t(typeKey(type))}</span>
          </div>
          <p className="help">{t("embed.previewNote", { w: size.width, h: size.height })}</p>
        </div>
        <div className="notice">
          <Icon name="info" />
          <div>
            <p>{t("embed.blocked")}</p>
            {policy === "list" && <p>{t("embed.policyHint")}</p>}
          </div>
        </div>
        <p className="help">{t("embed.ratioNote")}</p>
      </div>
    </Sheet>
  );
}
