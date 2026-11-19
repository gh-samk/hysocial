import { useEffect, useRef, useState } from "react";
import { Button, Notice, type T } from "./ui.tsx";

type Props = { t: T; codes: string[]; onDone: () => void };

/** Neue Wiederherstellungscodes einmalig anzeigen (wie im Setup: kopieren, herunterladen, Bestätigung). Codes bleiben im Komponentenzustand. */
export default function RecoveryCodes({ t, codes, onDone }: Props) {
  const [confirmed, setConfirmed] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => title.current?.focus(), []);
  useEffect(() => {
    if (confirmed) return;
    const leave = (e: BeforeUnloadEvent) => e.preventDefault(); // der Browser zeigt seinen eigenen Text
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [confirmed]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setHint(t("setup.recoveryCopied"));
    } catch {
      setHint(t("setup.recoveryCopyFailed"));
    }
  }

  function download() {
    const text = `${t("setup.recoveryTitle")}\n${new Date().toLocaleDateString("sv")}\n\n${codes.join("\n")}\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    Object.assign(document.createElement("a"), {
      href: url,
      download: t("setup.recoveryFileName"),
    }).click();
    URL.revokeObjectURL(url);
    setHint(t("setup.recoveryDownloaded"));
  }

  return (
    <div className="recovery-new">
      <h4 ref={title} tabIndex={-1}>
        {t("account.codesNewTitle")}
      </h4>
      <p>{t("account.codesNewIntro")}</p>
      <Notice kind="warning">{t("setup.recoveryWarning")}</Notice>
      <ol className="codes" aria-label={t("setup.recoveryListLabel")}>
        {codes.map((c) => (
          <li key={c} className="mono">
            {c}
          </li>
        ))}
      </ol>
      <div className="actions">
        <Button kind="secondary" type="button" onClick={copy}>
          {t("setup.recoveryCopy")}
        </Button>
        <Button kind="secondary" type="button" onClick={download}>
          {t("setup.recoveryDownload")}
        </Button>
      </div>
      <p className="help" role="status">
        {hint}
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        <span>{t("setup.recoveryConfirm")}</span>
      </label>
      <button
        type="button"
        className="btn btn-secondary"
        aria-disabled={!confirmed}
        onClick={() => (confirmed ? onDone() : setHint(t("setup.recoveryNeedConfirm")))}
      >
        {t("account.codesDone")}
      </button>
    </div>
  );
}
