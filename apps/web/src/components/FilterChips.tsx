import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { TIP_HIDE_MS, TIP_WARM_MS, tipAllowed, tipDelay, tipLeft } from "../lib/chips.ts";
import { Icon } from "./ui.tsx";

export type Chip<K extends string> = {
  key: K;
  icon: Parameters<typeof Icon>[0]["name"];
  label: string;
};

type Tip = { text: string; anchor: DOMRect | null; show: boolean; warm: boolean };

/**
 * Filter als verbundenes Segment: ab 1024 alle mit Wort, darunter nur Symbole (der aktive zeigt das Wort, CSS).
 * Der Name kommt immer aus aria-label. Ein gemeinsamer Tooltip bei Maus-Hover (verzögert) und Tastaturfokus;
 * Escape schließt, der Zeiger darf hinein (WCAG 1.4.13).
 */
export default function FilterChips<K extends string>({
  items,
  value,
  onChange,
  label,
  onMedia = false,
}: {
  items: readonly Chip<K>[];
  value: K;
  onChange: (key: K) => void;
  label: string;
  onMedia?: boolean;
}) {
  const [tip, setTip] = useState<Tip>({ text: "", anchor: null, show: false, warm: false });
  const [left, setLeft] = useState(0);
  const tipEl = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const hideTimer = useRef(0);
  const warmTimer = useRef(0);
  const warm = useRef(false);
  const dismissed = useRef<HTMLElement | null>(null);

  const show = (chip: HTMLElement) => {
    if (
      !tipAllowed({
        pressed: chip.getAttribute("aria-pressed") === "true",
        dismissed: dismissed.current === chip,
      })
    )
      return;
    clearTimeout(hideTimer.current);
    setTip({
      text: chip.getAttribute("aria-label") ?? "",
      anchor: chip.getBoundingClientRect(),
      show: true,
      warm: warm.current,
    });
  };
  const hide = (delay = 0) => {
    clearTimeout(timer.current);
    clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      setTip((t) => (t.show ? { ...t, show: false } : t));
      warm.current = true;
      clearTimeout(warmTimer.current);
      warmTimer.current = window.setTimeout(() => (warm.current = false), TIP_WARM_MS);
    }, delay);
  };
  // Breite des Tooltips erst nach dem Setzen des Textes messen.
  useLayoutEffect(() => {
    if (tip.anchor && tipEl.current)
      setLeft(
        tipLeft(tip.anchor.left, tip.anchor.width, tipEl.current.offsetWidth, window.innerWidth),
      );
  }, [tip.anchor, tip.text]);
  useEffect(() => {
    const away = () => hide();
    document.addEventListener("scroll", away, { capture: true, passive: true });
    return () => {
      document.removeEventListener("scroll", away, { capture: true });
      clearTimeout(timer.current);
      clearTimeout(hideTimer.current);
      clearTimeout(warmTimer.current);
    };
  }, []);

  return (
    <div
      className={onMedia ? "segment filter scroll on-media" : "segment filter scroll"}
      role="group"
      aria-label={label}
    >
      {items.map((c) => (
        <button
          key={c.key}
          type="button"
          aria-label={c.label}
          aria-pressed={c.key === value}
          onClick={() => {
            hide();
            onChange(c.key);
          }}
          onPointerEnter={(e) => {
            if (e.pointerType !== "mouse") return;
            const chip = e.currentTarget;
            clearTimeout(timer.current);
            timer.current = window.setTimeout(() => show(chip), tipDelay(warm.current));
          }}
          onPointerLeave={(e) => {
            if (e.pointerType !== "mouse") return;
            if (dismissed.current === e.currentTarget) dismissed.current = null;
            hide(TIP_HIDE_MS);
          }}
          onFocus={(e) => {
            e.currentTarget.scrollIntoView({ inline: "nearest", block: "nearest" });
            if (e.currentTarget.matches(":focus-visible")) show(e.currentTarget);
          }}
          onBlur={() => {
            dismissed.current = null;
            hide();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && tip.show) {
              dismissed.current = e.currentTarget;
              hide();
            }
          }}
        >
          <Icon name={c.icon} size={24} />
          <span className="lbl">{c.label}</span>
        </button>
      ))}
      <div
        ref={tipEl}
        role="tooltip"
        className={`tip${tip.show ? " show" : ""}${tip.warm ? " warm" : ""}${onMedia ? " on-media" : ""}`}
        style={{ left, top: (tip.anchor?.bottom ?? 0) - 2 }}
        onPointerEnter={() => clearTimeout(hideTimer.current)}
        onPointerLeave={() => hide(TIP_HIDE_MS)}
      >
        {tip.text}
      </div>
    </div>
  );
}
