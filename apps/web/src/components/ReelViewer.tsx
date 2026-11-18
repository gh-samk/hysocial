import { useEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { REELS_EVENT, reelStep, type ReelItem } from "../lib/public.ts";
import type { T } from "./ui.tsx";
import { Notice } from "./ui.tsx";

type Props = { locale: Locale; items: ReelItem[] };

/** Beim Entfernen oder Wechsel: anhalten und Datei freigeben (Speicher, Datenverbrauch). */
const unload = (v: HTMLVideoElement) => () => {
  v.pause();
  v.removeAttribute("src");
  v.load();
};

/** Ein Reel: native Controls, startet nie von selbst, kein loop, kein Weiter nach dem Ende. */
export function ReelStage({ t, item, fade }: { t: T; item: ReelItem; fade: boolean }) {
  const [state, setState] = useState<"idle" | "played" | "ended" | "error">("idle");
  return (
    <div className={fade ? "reel-stage reel-fade" : "reel-stage"}>
      <video
        ref={unload}
        controls
        preload="none"
        playsInline
        src={item.src}
        poster={item.poster ?? undefined}
        aria-label={item.title || t("media.untitled")}
        onPlay={() => setState("played")}
        onEnded={() => setState("ended")}
        onError={() => setState("error")}
      />
      <p className="reel-title">{item.title || t("media.untitled")}</p>
      {state === "idle" && <p className="muted">{t("reel.start")}</p>}
      {state === "ended" && <p className="muted">{t("reel.ended")}</p>}
      {state === "error" && (
        <Notice kind="danger">
          <p>{t("reel.loadError")}</p>
        </Notice>
      )}
    </div>
  );
}

export default function ReelViewer({ locale, items: initial }: Props) {
  const t = createT(locale);
  const [items, setItems] = useState(initial);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [fade, setFade] = useState(false);
  const [note, setNote] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);

  // Vom Raster nachgeladene Reels kommen dazu.
  useEffect(() => {
    const add = (e: Event) => setItems((l) => [...l, ...(e as CustomEvent<ReelItem[]>).detail]);
    window.addEventListener(REELS_EVENT, add);
    return () => window.removeEventListener(REELS_EVENT, add);
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (open && d && !d.open) {
      d.showModal();
      box.current?.focus(); // Fokus auf den Container: Pfeiltasten wechseln sofort
    }
  }, [open]);

  if (items.length === 0) return null;
  const cur = items[index] ?? items[0]!;
  const total = items.length;

  function go(dir: -1 | 1, animated: boolean) {
    const s = reelStep(index, dir, total);
    if (s.edge) return setNote(t(s.edge === "first" ? "reel.first" : "reel.last"));
    setFade(animated);
    setIndex(s.index);
    setNote(
      t("reel.announce", {
        title: items[s.index]!.title || t("media.untitled"),
        current: s.index + 1,
        total,
      }),
    );
  }

  // Pfeile gehören dem Video und Schiebereglern (Position), sonst wechseln sie das Reel.
  function onKeyDown(e: React.KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (el.closest("video") || (el instanceof HTMLInputElement && el.type === "range")) return;
    e.preventDefault();
    go(e.key === "ArrowLeft" ? -1 : 1, false);
  }

  return (
    <>
      <button
        type="button"
        className="btn btn-secondary"
        onClick={() => {
          setIndex(0);
          setNote("");
          setOpen(true);
        }}
      >
        {t("reel.open")}
      </button>
      <dialog
        ref={dialog}
        className="reel-dialog"
        aria-label={t("reel.dialogLabel")}
        onClose={() => setOpen(false)}
        onKeyDown={onKeyDown}
      >
        <div ref={box} tabIndex={-1} className="reel-box">
          <div className="reel-head">
            <span className="reel-pos">{t("reel.position", { current: index + 1, total })}</span>
            <a className="text-link" href={`/p/${cur.publicId}`}>
              {t("reel.openPost")}
            </a>
            <button
              type="button"
              className="icon-btn"
              aria-label={t("reel.close")}
              onClick={() => dialog.current?.close()}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          {open && <ReelStage key={cur.publicId} t={t} item={cur} fade={fade} />}
          <div className="reel-foot">
            <button
              type="button"
              className="btn btn-secondary"
              aria-disabled={index === 0 || undefined}
              onClick={() => go(-1, true)}
            >
              <span aria-hidden="true">←</span> {t("reel.prev")}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              aria-disabled={index === total - 1 || undefined}
              onClick={() => go(1, true)}
            >
              {t("reel.next")} <span aria-hidden="true">→</span>
            </button>
          </div>
          <p className="reel-keys help">{t("reel.keysHint")}</p>
          <p className="visually-hidden" aria-live="polite">
            {note}
          </p>
        </div>
      </dialog>
    </>
  );
}
