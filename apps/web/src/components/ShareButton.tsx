import { useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import type { MediaType } from "../lib/media.ts";
import type { EmbedPolicy } from "../lib/share.ts";
import EmbedDialog from "./EmbedDialog.tsx";
import { Sheet } from "./Sheet.tsx";
import { Icon } from "./ui.tsx";

/** Was das Teilen-Sheet zum Einbetten braucht; fehlt es (Tweets), gibt es keinen Einbetten-Knopf. */
export type EmbedInfo = {
  publicId: string;
  type: MediaType;
  origin: string;
  policy: EmbedPolicy;
  /** Passwort oder privat: Knopf gesperrt, Kurzhinweis. */
  restricted?: boolean;
  /** Breite durch Höhe (Bilder). */
  ratio?: number | null;
};

/**
 * Teilen-Pfeil, öffnet das Teilen-Sheet: Link volle Breite, darunter "Link kopieren" (primär) und "Teilen" (nur mit Web-Share-API),
 * darunter "Einbetten". Abbruch im Systemdialog ist kein Fehler.
 */
export default function ShareButton({
  locale,
  url,
  title,
  className = "iconbtn",
  embed,
}: {
  locale: Locale;
  url: string;
  title: string;
  className?: string;
  embed?: EmbedInfo;
}) {
  const t = createT(locale);
  const [open, setOpen] = useState<"share" | "embed" | null>(null);
  const [said, setSaid] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setSaid(t("shareSheet.copied"));
    } catch {
      setSaid(t("shareSheet.copyFailed"));
    }
  }
  async function system() {
    try {
      await navigator.share({ title, url });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        setSaid(t("shareSheet.copyFailed"));
    }
  }
  const policy = embed && embed.policy !== "off" ? embed.policy : null;
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={className}
        aria-label={t("stream.share")}
        data-tip={t("stream.share")}
        aria-haspopup="dialog"
        onClick={() => {
          setSaid("");
          setOpen("share");
        }}
      >
        <Icon name="share" size={24} />
      </button>
      {open === "share" && (
        <Sheet locale={locale} title={t("shareSheet.title")} onClose={() => setOpen(null)}>
          <div className="stack4">
            <div className="field">
              <label htmlFor="share-link">{t("shareSheet.linkLabel")}</label>
              <input
                id="share-link"
                className="input mono"
                readOnly
                value={url}
                onFocus={(e) => e.currentTarget.select()}
              />
            </div>
            <div className="sharerow">
              <button type="button" className="btn btn-primary" onClick={() => void copy()}>
                <Icon name="copy" size={24} />
                {t("shareSheet.copyLink")}
              </button>
              {canShare && (
                <button type="button" className="btn btn-secondary" onClick={() => void system()}>
                  <Icon name="share" size={24} />
                  {t("shareSheet.systemShare")}
                </button>
              )}
            </div>
            {embed && policy && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-block"
                  disabled={embed.restricted}
                  aria-describedby={embed.restricted ? "share-embed-hint" : undefined}
                  onClick={() => setOpen("embed")}
                >
                  <Icon name="code" size={24} />
                  {t("embed.button")}
                </button>
                {embed.restricted && (
                  <p className="help" id="share-embed-hint">
                    {t("embed.blockedShort")}
                  </p>
                )}
              </>
            )}
            <p className="help" role="status">
              {said}
            </p>
          </div>
        </Sheet>
      )}
      {open === "embed" && embed && policy && (
        <EmbedDialog
          locale={locale}
          origin={embed.origin}
          publicId={embed.publicId}
          type={embed.type}
          title={title}
          ratio={embed.ratio}
          policy={policy}
          onClose={() => {
            setOpen(null);
            trigger.current?.focus();
          }}
        />
      )}
    </>
  );
}
