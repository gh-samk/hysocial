import { useEffect, useRef } from "react";
import { statusKey, visibilityKey, type MediaStatus, type Visibility } from "../lib/media.ts";
import { Notice, Spinner, type T } from "./ui.tsx";

const CIRCLE = "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0";
const TRIANGLE =
  "M12 9v4m0 3.5h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z";
/** Strichzeichnungen (24er Raster, 1,5 Strich) je Status und Sichtbarkeit. */
const CHIP_ICONS: Record<MediaStatus | Visibility, string[]> = {
  uploading: ["M12 19V5m0 0-6 6m6-6 6 6"],
  processing: [CIRCLE, "M12 7v5l3 2"],
  ready: ["M5 12.5 10 17.5 19 7"],
  failed: [TRIANGLE],
  public: [CIRCLE, "M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"],
  unlisted: [
    "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  ],
  password: ["M4.5 15a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0", "M10.5 12.5 19 4m-3 3 3 3m-5-1 2 2"],
  private: [
    "M7 11h10a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2Z",
    "M8 11V8a4 4 0 0 1 8 0v3",
  ],
};

/** Status oder Sichtbarkeit als Chip: Icon und Text, nie nur Farbe; processing/ready/failed haben eigene Farben. */
export function Chip({ kind, t }: { kind: MediaStatus | Visibility; t: T }) {
  const isStatus =
    kind !== "public" && kind !== "unlisted" && kind !== "password" && kind !== "private";
  return (
    <span className={`chip${isStatus ? ` chip-${kind}` : ""}`}>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {CHIP_ICONS[kind].map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
      {t(isStatus ? statusKey(kind) : visibilityKey(kind))}
    </span>
  );
}

type DeleteProps = {
  t: T;
  open: boolean;
  title: string;
  busy: boolean;
  failed: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Native modale <dialog>: Fokusfalle, Escape und inert nativ; Fokus startet auf "Abbrechen" (erstes fokussierbares Element). */
export function DeleteDialog({ t, open, title, busy, failed, onCancel, onConfirm }: DeleteProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="delete-title"
      aria-describedby="delete-body"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel(); // Klick auf den Hintergrund
      }}
    >
      <div className="dialog-body">
        <h2 id="delete-title">{t("media.deleteTitle")}</h2>
        <p id="delete-body">{t("media.deleteBody", { title })}</p>
        {failed && <Notice kind="danger">{t("media.deleteError")}</Notice>}
        <div className="dialog-actions">
          <button
            type="button"
            className="btn btn-secondary"
            aria-disabled={busy || undefined}
            onClick={() => !busy && onCancel()}
          >
            {t("media.deleteCancel")}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            aria-disabled={busy || undefined}
            aria-busy={busy || undefined}
            onClick={() => !busy && onConfirm()}
          >
            {busy && <Spinner />}
            {busy ? t("media.deleting") : t("media.deleteConfirm")}
          </button>
        </div>
      </div>
    </dialog>
  );
}
