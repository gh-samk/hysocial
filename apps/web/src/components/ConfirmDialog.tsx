import { useEffect, useId, useRef } from "react";
import { Notice, Spinner } from "./ui.tsx";

type Props = {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  busyLabel: string;
  busy: boolean;
  /** Fehlertext der letzten Aktion; der Dialog bleibt dann offen. */
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Rückfrage vor einer unumkehrbaren Aktion (Widerrufen, Löschen): natives modales <dialog>, Fokus startet auf "Abbrechen". */
export default function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  busyLabel,
  busy,
  error,
  onCancel,
  onConfirm,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const uid = useId();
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
      aria-labelledby={`${uid}-t`}
      aria-describedby={`${uid}-b`}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="dialog-body">
        <h2 id={`${uid}-t`}>{title}</h2>
        <p id={`${uid}-b`}>{body}</p>
        {error && <Notice kind="danger">{error}</Notice>}
        <div className="dialog-actions">
          <button
            type="button"
            className="btn btn-secondary"
            aria-disabled={busy || undefined}
            onClick={() => !busy && onCancel()}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            aria-disabled={busy || undefined}
            aria-busy={busy || undefined}
            onClick={() => !busy && onConfirm()}
          >
            {busy && <Spinner />}
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
