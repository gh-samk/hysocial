import { useEffect, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import NoteComposer from "./NoteComposer.tsx";
import { Sheet } from "./Sheet.tsx";
import { Icon } from "./ui.tsx";

/**
 * "+" der Navigation: Sheet mit Foto oder Video und Podcast-Folge (Upload-Seite) und Tweet (Editor als Modal).
 * Ausgelöst per Ereignis hysocial:new (Navigation, Beitragsliste); der Fokus kehrt beim Schließen zum Auslöser zurück.
 */
export default function NewSheet({
  locale,
  csrf,
  notesEnabled,
}: {
  locale: Locale;
  csrf: string;
  notesEnabled: boolean;
}) {
  const t = createT(locale);
  const [step, setStep] = useState<"menu" | "note" | null>(null);
  const close = () => setStep(null);

  useEffect(() => {
    const open = () => setStep("menu");
    window.addEventListener("hysocial:new", open);
    return () => window.removeEventListener("hysocial:new", open);
  }, []);

  const rows = [
    { id: "media", icon: "photoUp", href: `/admin/upload?lang=${locale}` },
    { id: "note", icon: "note", off: !notesEnabled },
    { id: "podcast", icon: "podcast", href: `/admin/upload?type=podcast&lang=${locale}` },
  ] as const;

  return (
    <>
      {step === "menu" && (
        <Sheet locale={locale} title={t("newSheet.title")} onClose={close}>
          <ul className="sheet-list">
            {rows.map((r) => {
              const off = "off" in r && r.off;
              const body = (
                <>
                  <span className="sheet-opt-ic">
                    <Icon name={r.icon} size={24} />
                  </span>
                  <span>
                    <b>{t(`newSheet.${r.id}`)}</b>
                    <small>{t(off ? "newSheet.noteOff" : `newSheet.${r.id}Help`)}</small>
                  </span>
                  <Icon name="chevronRight" size={24} />
                </>
              );
              return (
                <li key={r.id}>
                  {"href" in r ? (
                    <a className="sheet-opt" href={r.href}>
                      {body}
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="sheet-opt"
                      aria-disabled={off || undefined}
                      onClick={() => !off && setStep("note")}
                    >
                      {body}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </Sheet>
      )}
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
