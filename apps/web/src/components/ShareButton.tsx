import { useEffect, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { Icon } from "./ui.tsx";

/** Teilen-Pfeil: Systemdialog (Web Share), sonst Link kopieren mit Rückmeldung. Abbruch im Systemdialog ist kein Fehler. */
export default function ShareButton({
  locale,
  url,
  title,
  className = "icon-btn icon-btn-quiet",
}: {
  locale: Locale;
  url: string;
  title: string;
  className?: string;
}) {
  const t = createT(locale);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(""), 3500);
    return () => clearTimeout(id);
  }, [msg]);
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title, url });
      else {
        await navigator.clipboard.writeText(url);
        setMsg(t("shareSheet.copied"));
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        setMsg(t("shareSheet.copyFailed"));
    }
  }
  return (
    <>
      <button type="button" className={className} aria-label={t("stream.share")} onClick={share}>
        <Icon name="share" size={24} />
      </button>
      <span className={msg ? "share-msg" : "visually-hidden"} role="status">
        {msg}
      </span>
    </>
  );
}
