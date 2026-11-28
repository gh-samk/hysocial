import { useEffect, useRef, useState } from "react";
import {
  relUrl,
  statusKey,
  visibilityKey,
  type MediaStatus,
  type MediaType,
  type Visibility,
} from "../lib/media.ts";
import type { Key } from "@hysocial/i18n";
import { Icon, Notice, Pill, Spinner, type T } from "./ui.tsx";

type IconName = Parameters<typeof Icon>[0]["name"];

const DELETE_KEYS = {
  media: {
    title: "media.deleteTitle",
    body: "media.deleteBody",
    confirm: "media.deleteConfirm",
    busy: "media.deleting",
    error: "media.deleteError",
  },
  note: {
    title: "notes.deleteTitle",
    body: "notes.deleteBody",
    confirm: "notes.deleteConfirm",
    busy: "media.deleting",
    error: "media.deleteError",
  },
  discard: {
    title: "ai.discardTitle",
    body: "ai.discardBody",
    confirm: "ai.discardConfirm",
    busy: "media.deleting",
    error: "media.deleteError",
  },
  publish: {
    title: "ai.publishTitle",
    body: "ai.publishBody",
    confirm: "ai.publishConfirm",
    busy: "composer.publishing",
    error: "media.saveError",
  },
  bulkPublish: {
    title: "ai.bulkPublish",
    body: "ai.bulkPublishBody",
    confirm: "ai.bulkPublish",
    busy: "composer.publishing",
    error: "media.saveError",
  },
  bulkDiscard: {
    title: "ai.bulkDiscard",
    body: "ai.bulkDiscardBody",
    confirm: "ai.bulkDiscard",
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

const PILL: Record<MediaStatus | Visibility, { icon: IconName; tone?: "ok" | "warn" | "bad" }> = {
  uploading: { icon: "upload", tone: "warn" },
  processing: { icon: "hourglass", tone: "warn" },
  ready: { icon: "circleCheck", tone: "ok" },
  failed: { icon: "warning", tone: "bad" },
  public: { icon: "world", tone: "ok" },
  unlisted: { icon: "link" },
  password: { icon: "key" },
  private: { icon: "lock" },
};

/** Status oder Sichtbarkeit als Pill: Symbol und Text, Farbe trägt nie allein. */
export function Chip({ kind, t }: { kind: MediaStatus | Visibility; t: T }) {
  const isStatus =
    kind !== "public" && kind !== "unlisted" && kind !== "password" && kind !== "private";
  return (
    <Pill kind={PILL[kind].tone} icon={PILL[kind].icon}>
      {t(isStatus ? statusKey(kind) : visibilityKey(kind))}
    </Pill>
  );
}

/** "Entwurf von KI": Pill mit Roboter-Symbol (Liste, Kartenliste, Bearbeiten). */
export const DraftPill = ({ t }: { t: T }) => (
  <Pill kind="acc" icon="robot">
    {t("ai.draftPill")}
  </Pill>
);

type DeleteProps = {
  t: T;
  open: boolean;
  title: string;
  busy: boolean;
  failed: boolean;
  /** Welche Texte: Beitrag (Standard), Sammlung, KI-Entwurf verwerfen oder veröffentlichen (ohne Gefahrfarbe). */
  scope?: keyof typeof DELETE_KEYS;
  /** Weitere Platzhalter des Textes, z. B. die Anzahl bei Sammelaktionen. */
  params?: Record<string, string | number>;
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
  params,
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
        <p id="delete-body">{t(k.body, { title, ...params })}</p>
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
            className={
              scope === "publish" || scope === "bulkPublish" ? "btn btn-primary" : "btn btn-danger"
            }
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

/** Vorschau 48 x 48 (0 Radius, Format bleibt zugeschnitten sichtbar); ohne Bild oder bei Ladefehler das Typ-Symbol, bei KI-Herkunft ein Roboter-Abzeichen. */
export function MediaThumb({
  type,
  previewUrl,
  fromAi,
  aiLabel,
}: {
  type: MediaType;
  previewUrl: string | null;
  fromAi?: boolean;
  aiLabel?: string;
}) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="thw">
      <span className="th" data-type={type}>
        {previewUrl && !broken ? (
          <img
            src={relUrl(previewUrl)}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setBroken(true)}
          />
        ) : (
          <Icon name={type} />
        )}
        {(type === "reel" || type === "video") && previewUrl && !broken && (
          <i className="th-play" aria-hidden="true">
            <Icon name="play" size={16} />
          </i>
        )}
      </span>
      {fromAi && (
        <i className="aib" title={aiLabel}>
          <Icon name="robot" size={16} />
        </i>
      )}
    </span>
  );
}
