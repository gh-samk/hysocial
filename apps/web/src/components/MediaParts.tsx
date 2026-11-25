import { useEffect, useRef, useState } from "react";
import {
  ratioVar,
  relUrl,
  statusKey,
  visibilityKey,
  type MediaStatus,
  type MediaType,
  type Visibility,
} from "../lib/media.ts";
import type { Key } from "@hysocial/i18n";
import { Icon, Notice, Spinner, type T } from "./ui.tsx";

const DELETE_KEYS = {
  media: {
    title: "media.deleteTitle",
    body: "media.deleteBody",
    confirm: "media.deleteConfirm",
    busy: "media.deleting",
    error: "media.deleteError",
  },
  collection: {
    title: "collection.deleteTitle",
    body: "collection.deleteBody",
    confirm: "collection.deleteConfirm",
    busy: "collection.deleting",
    error: "collection.deleteError",
  },
} as const satisfies Record<string, Record<string, Key>>;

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
  /** Welche Texte: Beitrag (Standard) oder Sammlung. */
  scope?: keyof typeof DELETE_KEYS;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Native modale <dialog>: Fokusfalle, Escape und inert nativ; Fokus startet auf "Abbrechen" (erstes fokussierbares Element). */
export function DeleteDialog({
  t,
  open,
  title,
  busy,
  failed,
  scope = "media",
  onCancel,
  onConfirm,
}: DeleteProps) {
  const k = DELETE_KEYS[scope];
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
        <h2 id="delete-title">{t(k.title)}</h2>
        <p id="delete-body">{t(k.body, { title })}</p>
        {failed && <Notice kind="danger">{t(k.error)}</Notice>}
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
            {busy ? t(k.busy) : t(k.confirm)}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Vorschau-Kachel der Medienliste; ohne previewUrl oder bei Ladefehler das Typ-Symbol statt eines leeren Rahmens. */
export function MediaThumb({ type, previewUrl }: { type: MediaType; previewUrl: string | null }) {
  const [broken, setBroken] = useState(false);
  return (
    <span
      className="media-thumb"
      style={{ aspectRatio: type === "image" ? "1 / 1" : ratioVar(type) }}
      data-type={type}
    >
      {previewUrl && !broken ? (
        <img
          src={relUrl(previewUrl)}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
        />
      ) : (
        <span className="media-thumb-empty">
          <Icon name={type} />
        </span>
      )}
    </span>
  );
}
