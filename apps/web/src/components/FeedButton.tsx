import { useState } from "react";
import { createT, type Key, type Locale } from "@hysocial/i18n";
import { Sheet } from "./Sheet.tsx";
import { Icon } from "./ui.tsx";

/** RSS-Symbol neben "Teilen": öffnet ein Fenster mit der Feed-Adresse zum Kopieren (kein Direktlink, Feed-Reader brauchen die Adresse). */
export default function FeedButton({
  locale,
  url,
  label,
  hint,
  className = "iconbtn",
}: {
  locale: Locale;
  url: string;
  label: Key;
  hint: Key;
  className?: string;
}) {
  const t = createT(locale);
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setSaid(t("shareSheet.copied"));
    } catch {
      setSaid(t("shareSheet.copyFailed"));
    }
  }
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={t(label)}
        data-tip={t(label)}
        aria-haspopup="dialog"
        onClick={() => {
          setSaid("");
          setOpen(true);
        }}
      >
        <Icon name="rss" size={24} />
      </button>
      {open && (
        <Sheet locale={locale} title={t(label)} onClose={() => setOpen(false)}>
          <div className="stack4">
            <div className="field">
              <label htmlFor="feed-link">{t("feed.linkLabel")}</label>
              <input
                id="feed-link"
                className="input mono"
                readOnly
                value={url}
                onFocus={(e) => e.currentTarget.select()}
              />
              <p className="help">{t(hint)}</p>
            </div>
            <div className="sharerow">
              <button type="button" className="btn btn-primary" onClick={() => void copy()}>
                <Icon name="copy" size={24} />
                {t("shareSheet.copyLink")}
              </button>
            </div>
            <p className="help" role="status">
              {said}
            </p>
          </div>
        </Sheet>
      )}
    </>
  );
}
