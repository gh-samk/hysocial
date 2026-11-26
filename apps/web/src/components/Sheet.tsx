import { useEffect, useId, useRef, type ReactNode } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { formatRate, RATES } from "../lib/player.ts";
import { Icon } from "./ui.tsx";

/** Wischen am Griff: ab 96 px Weg oder 0,5 px/ms schließt das Sheet, sonst federt es zurück (m5-spec 0.9). */
export const SWIPE_CLOSE_PX = 96;
export const SWIPE_CLOSE_SPEED = 0.5;
export const swipeCloses = (dy: number, ms: number) =>
  dy > SWIPE_CLOSE_PX || dy / Math.max(1, ms) > SWIPE_CLOSE_SPEED;

/**
 * Boden-Sheet mit Griff (mobil) bzw. zentrierter Dialog (ab 768) als natives <dialog>: Fokusfalle, Escape, Scrim und
 * Rückgabe des Fokus an den Auslöser kommen vom Browser. Wird nur eingehängt, solange es offen ist.
 */
export function Sheet({
  locale,
  title,
  onClose,
  guard,
  wide,
  children,
}: {
  locale: Locale;
  title: string;
  onClose: () => void;
  /** Vor jedem Schließen durch Nutzer (Escape, Knopf, Tipp daneben, Wischen): true = Schließen verhindert (z. B. Rückfrage). */
  guard?: () => boolean;
  wide?: boolean;
  children: ReactNode;
}) {
  const t = createT(locale);
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useRef({ y: 0, t: 0, dy: 0 });
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const close = () => guard?.() || ref.current?.close();
  const grab = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      drag.current = { y: e.clientY, t: e.timeStamp, dy: 0 };
      e.currentTarget.setPointerCapture(e.pointerId);
      if (ref.current) ref.current.style.transition = "none";
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      if (!d.y || !ref.current) return;
      d.dy = Math.max(0, e.clientY - d.y);
      ref.current.style.transform = `translateY(${d.dy}px)`;
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      const d = drag.current;
      const el = ref.current;
      if (!d.y || !el) return;
      d.y = 0;
      el.style.transition = "transform var(--dur-base) var(--ease-out)";
      if (swipeCloses(d.dy, e.timeStamp - d.t) && !guard?.()) {
        el.style.transform = "translateY(100%)";
        window.setTimeout(() => el.close(), 160);
      } else el.style.transform = "";
    },
  };
  return (
    <dialog
      ref={ref}
      className={wide ? "sheet wide" : "sheet"}
      aria-labelledby={id}
      onClose={onClose}
      onCancel={(e) => guard?.() && e.preventDefault()}
      onClick={(e) => e.target === ref.current && close()}
    >
      <div className="grab" aria-hidden="true" {...grab} />
      <div className="sheet-in">
        <div className="sheet-h">
          <h2 id={id}>{title}</h2>
          <button type="button" className="iconbtn" aria-label={t("reel.close")} onClick={close}>
            <Icon name="close" size={24} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Tempo-Sheet: Schieberegler mit 7 Rasten, Wert groß, Wirkung sofort, bleibt offen (Schließen per Knopf, Escape oder Scrim). */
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
  const id = useId();
  const idx = Math.max(
    0,
    RATES.findIndex((r) => r === value),
  );
  const text = (r: number) => t("player.speedValue", { rate: formatRate(r, locale) });
  return (
    <Sheet locale={locale} title={t("player.speedTitle")} onClose={onClose}>
      <div className="speedsl">
        <output className="speedval" htmlFor={id} aria-live="polite">
          {text(RATES[idx]!)}
        </output>
        <input
          id={id}
          className="range"
          type="range"
          min={0}
          max={RATES.length - 1}
          step={1}
          value={idx}
          style={{ "--p": idx / (RATES.length - 1) } as React.CSSProperties}
          aria-label={t("player.speedTitle")}
          aria-valuetext={text(RATES[idx]!)}
          onChange={(e) => onChange(RATES[Number(e.target.value)]!)}
        />
        <div className="speedticks" aria-hidden="true">
          {RATES.map((r, i) => (
            <span key={r} className={i === idx ? "on" : undefined}>
              {r === 0.5 || r === 1 || r === 2 ? text(r) : ""}
            </span>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
