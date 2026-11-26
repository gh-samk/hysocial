import { useEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import type { MediaType } from "../lib/media.ts";
import NoteComposer from "./NoteComposer.tsx";
import { Sheet } from "./Sheet.tsx";
import UploadPanel from "./UploadPanel.tsx";
import { Icon } from "./ui.tsx";

type Step = "menu" | "media" | "note" | "podcast" | null;

/**
 * "+" der Admin-Leiste und dessen Sheet: Foto oder Video, Kurzbeitrag, Podcast-Folge.
 * Die Wahl ersetzt das Menü durch den Editor; der Fokus kehrt beim Schließen zum "+" zurück.
 * shortcut: ein laufender Upload läuft beim Schließen des Sheets im Hintergrund weiter (die Liste zieht nach), ohne Fortschrittsanzeige; bei Bedarf Upload-Zustand nach oben heben.
 */
export default function NewSheet({
  locale,
  csrf,
  notesEnabled,
  maxBytes,
  trigger = true,
}: {
  locale: Locale;
  csrf: string;
  notesEnabled: boolean;
  maxBytes: number;
  /** false: ohne eigenen Knopf (öffentliche Navigation löst das Ereignis hysocial:new aus). */
  trigger?: boolean;
}) {
  const t = createT(locale);
  const [step, setStep] = useState<Step>(null);
  const plus = useRef<HTMLButtonElement>(null);
  const close = () => {
    setStep(null);
    plus.current?.focus();
  };

  // Leere Medienliste und andere Seiten öffnen das Sheet ohne eigenen Knopf in der Leiste.
  useEffect(() => {
    const open = () => setStep("menu");
    window.addEventListener("hysocial:new", open);
    return () => window.removeEventListener("hysocial:new", open);
  }, []);

  const rows: {
    id: Exclude<Step, "menu" | null>;
    icon: "image" | "note" | "podcast";
    off?: boolean;
  }[] = [
    { id: "media", icon: "image" },
    { id: "note", icon: "note", off: !notesEnabled },
    { id: "podcast", icon: "podcast" },
  ];
  const upload = (type: MediaType, title: "newSheet.media" | "newSheet.podcast") => (
    <Sheet locale={locale} title={t(title)} onClose={close}>
      <UploadPanel locale={locale} csrf={csrf} maxBytes={maxBytes} initialType={type} inSheet />
    </Sheet>
  );

  return (
    <>
      {trigger && (
        <button
          ref={plus}
          type="button"
          className="nav-item nav-plus"
          aria-haspopup="dialog"
          onClick={() => setStep("menu")}
        >
          <span className="nav-ic">
            <Icon name="add" size={24} />
          </span>
          <span className="nav-label plus-label">{t("adminBar.new")}</span>
        </button>
      )}
      {step === "menu" && (
        <Sheet locale={locale} title={t("newSheet.title")} onClose={close}>
          <ul className="sheet-list">
            {rows.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className="sheet-opt"
                  aria-disabled={r.off || undefined}
                  onClick={() => !r.off && setStep(r.id)}
                >
                  <span className="sheet-opt-ic">
                    <Icon name={r.icon} size={24} />
                  </span>
                  <span>
                    <b>{t(`newSheet.${r.id}`)}</b>
                    <small>{t(r.off ? "newSheet.noteOff" : `newSheet.${r.id}Help`)}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {step === "media" && upload("image", "newSheet.media")}
      {step === "podcast" && upload("podcast", "newSheet.podcast")}
      {step === "note" && (
        <NoteComposer
          locale={locale}
          csrf={csrf}
          onSaved={() => location.assign(`/admin/notes?lang=${locale}`)}
          onClose={close}
        />
      )}
    </>
  );
}
