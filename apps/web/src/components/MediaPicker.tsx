import { useEffect, useId, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import {
  MEDIA_TYPES,
  relUrl,
  typeKey,
  type MediaItem,
  type MediaPage,
  type MediaType,
} from "../lib/media.ts";
import { Icon, Notice, Spinner } from "./ui.tsx";

export type PickerQuery = { types?: MediaType[]; visibility?: "public" };

type Props = {
  locale: Locale;
  open: boolean;
  mode: "single" | "multi";
  title: string;
  description?: string;
  /** Es werden nur fertige Medien geladen (status=ready); die Sichtbarkeit filtert die Oberfläche, die API kann das nicht. */
  query: PickerQuery;
  /** Schon enthaltene Medien: angehakt und nicht wählbar. */
  disabledIds?: string[];
  selected?: string[];
  confirmLabel: string;
  onConfirm: (items: MediaItem[]) => void;
  onCancel: () => void;
};

/** Native modale <dialog>; Inhalt (und Abruf) erst, solange sie offen ist. Fokus geht nativ an den Auslöser zurück. */
export default function MediaPicker(props: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { open, onCancel } = props;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      document.getElementById(titleId)?.focus(); // Screenreader hört zuerst den Zweck
    }
    if (!open && d.open) d.close();
  }, [open, titleId]);
  return (
    <dialog
      ref={ref}
      className="dialog picker-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      {open && <PickerBody {...props} titleId={titleId} />}
    </dialog>
  );
}

function PickerBody({
  locale,
  mode,
  title,
  description,
  query,
  disabledIds = [],
  selected: initial = [],
  confirmLabel,
  onConfirm,
  onCancel,
  titleId,
}: Props & { titleId: string }) {
  const t = createT(locale);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [type, setType] = useState<MediaType | "">(
    query.types?.length === 1 ? query.types[0]! : "",
  );
  const [loading, setLoading] = useState(true);
  const [slow, setSlow] = useState(false);
  const [more, setMore] = useState(false);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<string[]>(initial);
  const [hint, setHint] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null);
  const request = useRef(0);
  const forced = query.types?.length === 1;

  /** Lädt, bis mindestens ein passendes Medium da ist oder die Liste endet (die Sichtbarkeit filtert erst hier). */
  async function load(next: string | null, filterType: MediaType | "", append: boolean) {
    const mine = ++request.current;
    setFailed(false);
    if (append) setMore(true);
    else setLoading(true);
    let c = next;
    const found: MediaItem[] = [];
    do {
      const qs = new URLSearchParams({
        status: "ready",
        ...(filterType && { type: filterType }),
        ...(c && { cursor: c }),
      });
      const r = await post<MediaPage>(`/api/media?${qs}`, undefined, undefined, "GET");
      if (mine !== request.current) return;
      if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
      if (r.status !== 200) {
        setMore(false);
        setLoading(false);
        return setFailed(true);
      }
      found.push(
        ...r.data.items.filter((i) => !query.visibility || i.visibility === query.visibility),
      );
      c = r.data.nextCursor;
    } while (!found.length && c);
    setItems((p) => (append ? [...p, ...found] : found));
    setCursor(c);
    setMore(false);
    setLoading(false);
    if (append && found[0]) {
      setFocusId(found[0].id);
      setHint(t("grid.loadedAnnounce", { count: found.length }));
    }
  }

  useEffect(() => {
    void load(null, type, false);
    // einmal beim Öffnen; Filterwechsel ruft load selbst
  }, []);

  useEffect(() => {
    if (!loading) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), 300);
    return () => clearTimeout(timer);
  }, [loading]);

  useEffect(() => {
    if (focusId) document.getElementById(`pick-${focusId}`)?.focus();
  }, [focusId]);

  const toggle = (id: string) => {
    setHint("");
    setPicked((p) =>
      mode === "single" ? [id] : p.includes(id) ? p.filter((x) => x !== id) : [...p, id],
    );
  };
  function confirm() {
    const chosen = items.filter((i) => picked.includes(i.id) && !disabledIds.includes(i.id));
    if (!chosen.length) return setHint(t("picker.nothingSelected"));
    onConfirm(chosen);
  }
  const count = picked.filter((id) => !disabledIds.includes(id)).length;
  const empty = !loading && !failed && items.length === 0;

  return (
    <div className="dialog-body picker" aria-busy={loading || more || undefined}>
      <div className="picker-head">
        <h2 id={titleId} tabIndex={-1}>
          {title}
        </h2>
        <button type="button" className="icon-btn" aria-label={t("share.close")} onClick={onCancel}>
          <Icon name="close" />
        </button>
      </div>
      {description && <p className="help">{description}</p>}
      {mode === "multi" && !forced && (
        <div className="field">
          <label htmlFor={`${titleId}-type`}>{t("media.filterType")}</label>
          <select
            id={`${titleId}-type`}
            value={type}
            onChange={(e) => {
              const v = e.target.value as MediaType | "";
              setType(v);
              void load(null, v, false);
            }}
          >
            <option value="">{t("media.filterAll")}</option>
            {MEDIA_TYPES.map((v) => (
              <option key={v} value={v}>
                {t(typeKey(v))}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="picker-scroll">
        {slow && <p role="status">{t("media.loading")}</p>}
        {failed && (
          <Notice kind="danger">
            <p>{t("media.loadError")}</p>
            <button
              type="button"
              className="link-btn"
              onClick={() => void load(items.length ? cursor : null, type, items.length > 0)}
            >
              {t("app.retry")}
            </button>
          </Notice>
        )}
        {empty && (
          <div className="empty">
            <h3>{t("picker.emptyTitle")}</h3>
            <p>{t("picker.emptyBody")}</p>
            <a className="text-link" href={`/admin/media?lang=${locale}`}>
              {t("picker.emptyLink")}
            </a>
          </div>
        )}
        {items.length > 0 && (
          <fieldset className="pick-set">
            <legend className="visually-hidden">{t("picker.listLabel")}</legend>
            <ul className="pick-grid">
              {items.map((i) => {
                const locked = disabledIds.includes(i.id);
                return (
                  <li key={i.id}>
                    <label className="pick-tile">
                      <span className="pick-frame">
                        {i.previewUrl && (
                          <img src={relUrl(i.previewUrl)} alt="" loading="lazy" decoding="async" />
                        )}
                      </span>
                      <span className="pick-row">
                        <input
                          id={`pick-${i.id}`}
                          type={mode === "single" ? "radio" : "checkbox"}
                          name="pick"
                          checked={locked || picked.includes(i.id)}
                          disabled={locked}
                          onChange={() => toggle(i.id)}
                        />
                        <span className="pick-text">
                          <span className={`pick-title${i.title ? "" : " muted"}`}>
                            {i.title || t("media.untitled")}
                          </span>
                          {mode === "multi" && <span className="help">{t(typeKey(i.type))}</span>}
                          {locked && <span className="help">{t("picker.alreadyIn")}</span>}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        )}
        {cursor && items.length > 0 && (
          <button
            type="button"
            className="btn btn-secondary"
            aria-busy={more || undefined}
            onClick={() => !more && void load(cursor, type, true)}
          >
            {more && <Spinner />}
            {more ? t("media.loadingMore") : t("media.loadMore")}
          </button>
        )}
      </div>
      <div className="picker-foot">
        <p className="help" aria-live="polite">
          {hint || (mode === "multi" ? t("picker.selected", { count }) : "")}
        </p>
        <div className="dialog-actions">
          <button
            type="button"
            className="btn btn-primary"
            aria-disabled={count === 0 || undefined}
            onClick={confirm}
          >
            {confirmLabel}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            {t("picker.cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
