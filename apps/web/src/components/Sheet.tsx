import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { formatRate, RATES } from "../lib/player.ts";
import { Icon } from "./ui.tsx";

/**
 * Boden-Sheet (ab 768 zentrierter Dialog) als natives <dialog>: Fokusfalle, Escape und Rückgabe des Fokus kommen vom Browser.
 * Wird nur eingehängt, solange es offen ist. shortcut: kein Wisch nach unten am Griff, Schließen per Knopf, Escape oder Tipp daneben.
 */
export function Sheet({
  locale,
  title,
  onClose,
  guard,
  children,
}: {
  locale: Locale;
  title: string;
  onClose: () => void;
  /** Vor jedem Schließen durch Nutzer (Escape, Knopf, Tipp daneben): true = Schließen verhindert (z. B. Rückfrage). */
  guard?: () => boolean;
  children: ReactNode;
}) {
  const t = createT(locale);
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const close = () => guard?.() || ref.current?.close();
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={id}
      onClose={onClose}
      onCancel={(e) => guard?.() && e.preventDefault()}
      onClick={(e) => e.target === ref.current && close()}
    >
      <div className="sheet-panel">
        <div className="sheet-head">
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            className="icon-btn icon-btn-quiet"
            aria-label={t("reel.close")}
            onClick={close}
          >
            <Icon name="close" size={24} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Tempo-Sheet: sieben Stufen als Radio-Chips, Wirkung sofort; Mausklick schließt nach 180 ms, Pfeiltasten probieren nur. */
export function SpeedSheet({
  locale,
  value,
  onChange,
  onClose,
}: {
  locale: Locale;
  value: number;
  onChange: (rate: number) => void;
  onClose: () => void;
}) {
  const t = createT(locale);
  const box = useRef<HTMLFieldSetElement>(null);
  const closing = useRef(0);
  useEffect(() => () => clearTimeout(closing.current), []);
  const [said, setSaid] = useState("");
  useEffect(() => box.current?.querySelector<HTMLInputElement>("input:checked")?.focus(), []);
  return (
    <Sheet locale={locale} title={t("player.speedTitle")} onClose={onClose}>
      <fieldset className="seg" ref={box}>
        <legend className="visually-hidden">{t("player.speedTitle")}</legend>
        {RATES.map((r) => (
          <label key={r}>
            <input
              type="radio"
              name="rate"
              value={r}
              checked={r === value}
              onChange={() => {
                onChange(r);
                setSaid(
                  t("player.speedChanged", {
                    rate: t("player.speedValue", { rate: formatRate(r, locale) }),
                  }),
                );
              }}
              onClick={(e) => {
                // detail 0 = Tastatur: nur ausprobieren, nicht schließen
                const d = e.currentTarget.closest("dialog");
                if (e.detail > 0) closing.current = window.setTimeout(() => d?.close(), 180);
              }}
            />
            {t("player.speedValue", { rate: formatRate(r, locale) })}
            {r === 1 && <small>{t("player.speedNormal")}</small>}
          </label>
        ))}
      </fieldset>
      <p className="visually-hidden" role="status">
        {said}
      </p>
    </Sheet>
  );
}
