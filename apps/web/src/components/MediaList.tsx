import { useEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatDate } from "../lib/format.ts";
import {
  MEDIA_TYPES,
  STATUSES,
  canRetryProcessing,
  errorKey,
  mergeFirstPage,
  ratioVar,
  relUrl,
  shouldPoll,
  typeKey,
  statusKey,
  type MediaItem,
  type MediaPage,
  type MediaStatus,
  type MediaType,
} from "../lib/media.ts";
import { messageFor } from "../lib/outcome.ts";
import { usePoll } from "../lib/usePoll.ts";
import { Chip, DeleteDialog } from "./MediaParts.tsx";
import { Icon, Notice, Spinner } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  /** Seite 1 vom Server; null, wenn der Abruf dort scheiterte. */
  initial: MediaPage | null;
  /** Kommt von der Weiterleitung nach dem Löschen auf der Bearbeiten-Seite. */
  deleted?: boolean;
};

const EMPTY: MediaPage = { items: [], nextCursor: null };

export default function MediaList({ locale, csrf, initial, deleted }: Props) {
  const t = createT(locale);
  const [page, setPage] = useState<MediaPage>(initial ?? EMPTY);
  const [type, setType] = useState<MediaType | "">("");
  const [status, setStatus] = useState<MediaStatus | "">("");
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(initial === null);
  const [moreFailed, setMoreFailed] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [retryFailed, setRetryFailed] = useState<string | null>(null);
  const [target, setTarget] = useState<MediaItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [flash, setFlash] = useState(deleted === true);
  const [focusId, setFocusId] = useState<string | null>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  const request = useRef(0); // nur die jüngste Antwort zählt (Filterwechsel während einer Abfrage)

  const url = (f: { type: string; status: string }, cursor?: string) =>
    `/api/media?${new URLSearchParams({
      ...(f.type && { type: f.type }),
      ...(f.status && { status: f.status }),
      ...(cursor && { cursor }),
    })}`;
  const get = (path: string) => post<MediaPage>(path, undefined, undefined, "GET");
  const expired = () => location.assign(`/login?lang=${locale}&status=expired`);

  // Ladehinweis erst nach 300 ms: kurze Abfragen flackern nicht.
  useEffect(() => {
    if (!loading) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), 300);
    return () => clearTimeout(timer);
  }, [loading]);

  useEffect(() => {
    if (flash) flashRef.current?.focus();
  }, [flash]);

  useEffect(() => {
    if (focusId) document.getElementById(`edit-${focusId}`)?.focus();
  }, [focusId]);

  async function reload(f = { type, status }) {
    const mine = ++request.current;
    setLoading(true);
    setFailed(false);
    const r = await get(url(f));
    if (mine !== request.current) return;
    setLoading(false);
    if (r.status === 401) return expired();
    if (r.status === 200) {
      setPage(r.data);
      setMoreFailed(false);
    } else setFailed(true);
  }

  async function more() {
    if (loadingMore || !page.nextCursor) return;
    setLoadingMore(true);
    setMoreFailed(false);
    const mine = request.current;
    const r = await get(url({ type, status }, page.nextCursor));
    setLoadingMore(false);
    if (mine !== request.current) return;
    if (r.status === 401) return expired();
    if (r.status !== 200) return setMoreFailed(true);
    setFocusId(r.data.items[0]?.id ?? null);
    setPage((p) => ({ items: [...p.items, ...r.data.items], nextCursor: r.data.nextCursor }));
  }

  // Aktualisierung nur solange etwas verarbeitet wird; Fehler im Hintergrund bleiben still.
  const polling = !failed && shouldPoll(page.items);
  const refresh = async () => {
    const mine = request.current;
    const r = await get(url({ type, status }));
    if (r.status === 200 && mine === request.current) setPage((p) => mergeFirstPage(p, r.data));
  };
  usePoll(polling, refresh);

  // Der Upload meldet fertige Anlage per Fensterereignis: sofort nachladen statt auf den nächsten Abruf zu warten.
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    const on = () => void latest.current();
    window.addEventListener("hysocial:media-changed", on);
    return () => window.removeEventListener("hysocial:media-changed", on);
  }, []);

  function filter(next: { type: MediaType | ""; status: MediaStatus | "" }) {
    setType(next.type);
    setStatus(next.status);
    void reload(next);
  }

  async function retry(item: MediaItem) {
    setRetrying(item.id);
    setRetryFailed(null);
    const r = await post<MediaItem>(`/api/media/${item.id}/retry`, undefined, csrf);
    setRetrying(null);
    if (r.status === 401) return expired();
    if (r.status === 200)
      setPage((p) => ({
        ...p,
        items: p.items.map((i) =>
          i.id === item.id ? { ...i, ...r.data, previewUrl: i.previewUrl } : i,
        ),
      }));
    else setRetryFailed(messageFor(t, r));
  }

  async function confirmDelete() {
    if (!target || deleting) return;
    setDeleting(true);
    setDeleteFailed(false);
    const r = await post(`/api/media/${target.id}`, undefined, csrf, "DELETE");
    setDeleting(false);
    if (r.status === 401) return expired();
    if (r.status !== 204 && r.status !== 404) return setDeleteFailed(true); // 404: schon weg, auch gut
    const id = target.id;
    setTarget(null);
    setPage((p) => ({ ...p, items: p.items.filter((i) => i.id !== id) }));
    setFlash(true);
    flashRef.current?.focus();
  }

  const filtered = type !== "" || status !== "";
  const q = `?lang=${locale}`;
  const titleOf = (i: MediaItem) => i.title || t("media.untitled");

  return (
    <div aria-busy={loading || undefined}>
      {flash && (
        <div ref={flashRef} tabIndex={-1}>
          <Notice kind="success">{t("media.deleted")}</Notice>
        </div>
      )}
      <div className="filters">
        <div className="field">
          <label htmlFor="filter-type">{t("media.filterType")}</label>
          <select
            id="filter-type"
            value={type}
            onChange={(e) => filter({ type: e.target.value as MediaType | "", status })}
          >
            <option value="">{t("media.filterAll")}</option>
            {MEDIA_TYPES.map((v) => (
              <option key={v} value={v}>
                {t(typeKey(v))}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="filter-status">{t("media.filterStatus")}</label>
          <select
            id="filter-status"
            value={status}
            onChange={(e) => filter({ type, status: e.target.value as MediaStatus | "" })}
          >
            <option value="">{t("media.filterAll")}</option>
            {STATUSES.map((v) => (
              <option key={v} value={v}>
                {t(statusKey(v))}
              </option>
            ))}
          </select>
        </div>
      </div>

      {slow && <p role="status">{t("media.loading")}</p>}
      {failed && (
        <Notice kind="danger">
          <p>{t("media.loadError")}</p>
          <button type="button" className="link-btn" onClick={() => reload()}>
            {t("app.retry")}
          </button>
        </Notice>
      )}
      {retryFailed && <Notice kind="danger">{retryFailed}</Notice>}

      {!failed && page.items.length === 0 && !loading && (
        <div className="empty">
          {filtered ? (
            <>
              <p>{t("media.emptyFiltered")}</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => filter({ type: "", status: "" })}
              >
                {t("media.emptyFilteredReset")}
              </button>
            </>
          ) : (
            <>
              <h3>{t("media.emptyTitle")}</h3>
              <p>{t("media.emptyBody")}</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => document.getElementById("upload-choose")?.focus()}
              >
                {t("upload.choose")}
              </button>
            </>
          )}
        </div>
      )}

      {page.items.length > 0 && (
        <table className="media-table" role="table">
          <thead role="rowgroup" className="media-head">
            <tr role="row">
              {(
                [
                  "colTitle",
                  "colType",
                  "colStatus",
                  "colVisibility",
                  "colDate",
                  "colActions",
                ] as const
              ).map((k) => (
                <th key={k} role="columnheader" scope="col">
                  {t(`media.${k}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {page.items.map((i) => (
              <tr key={i.id} role="row">
                <td role="cell">
                  <div className="media-title-row">
                    <span className="media-thumb" style={{ aspectRatio: ratioVar(i.type) }}>
                      {i.previewUrl && (
                        <img src={relUrl(i.previewUrl)} alt="" loading="lazy" decoding="async" />
                      )}
                    </span>
                    <div>
                      <a
                        id={`edit-${i.id}`}
                        href={`/admin/media/${i.id}${q}`}
                        className={i.title ? undefined : "muted"}
                      >
                        {titleOf(i)}
                      </a>
                      {i.status === "processing" && (
                        <p className="help">{t("media.statusProcessingHint")}</p>
                      )}
                      {i.status === "failed" && (
                        <p className="row-error">
                          <Icon name="danger" />
                          <span>{t(errorKey(i.error))}</span>
                        </p>
                      )}
                    </div>
                  </div>
                </td>
                <td role="cell" data-label={t("media.colType")}>
                  {t(typeKey(i.type))}
                </td>
                <td role="cell" data-label={t("media.colStatus")}>
                  <Chip kind={i.status} t={t} />
                </td>
                <td role="cell" data-label={t("media.colVisibility")}>
                  <Chip kind={i.visibility} t={t} />
                </td>
                <td role="cell" data-label={t("media.colDate")}>
                  <time dateTime={i.createdAt} suppressHydrationWarning>
                    {formatDate(i.createdAt, locale)}
                  </time>
                </td>
                <td role="cell">
                  <div className="row-actions">
                    <a
                      className="text-link"
                      href={`/admin/media/${i.id}${q}`}
                      aria-label={t("media.editAria", { title: titleOf(i) })}
                    >
                      {t("media.rowEdit")}
                    </a>
                    {i.status === "ready" && (
                      <a
                        className="text-link"
                        href={`/p/${i.publicId}`}
                        aria-label={t("media.viewAria", { title: titleOf(i) })}
                      >
                        {t("media.rowView")}
                      </a>
                    )}
                    {i.status === "failed" && canRetryProcessing(i.error) && (
                      <button
                        type="button"
                        className="link-btn"
                        aria-busy={retrying === i.id || undefined}
                        onClick={() => retrying === null && retry(i)}
                      >
                        {retrying === i.id ? t("media.retrying") : t("media.retry")}
                      </button>
                    )}
                    <button
                      type="button"
                      className="link-btn"
                      aria-label={t("media.deleteAria", { title: titleOf(i) })}
                      onClick={() => {
                        setDeleteFailed(false);
                        setTarget(i);
                      }}
                    >
                      {t("media.rowDelete")}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {moreFailed && (
        <Notice kind="danger">
          <p>{t("media.loadError")}</p>
        </Notice>
      )}
      {page.nextCursor && (
        <button
          type="button"
          className="btn btn-secondary"
          aria-busy={loadingMore || undefined}
          onClick={more}
        >
          {loadingMore && <Spinner />}
          {loadingMore ? t("media.loadingMore") : t("media.loadMore")}
        </button>
      )}
      {polling && <p className="help">{t("media.refreshHint")}</p>}

      <DeleteDialog
        t={t}
        open={target !== null}
        title={target ? titleOf(target) : ""}
        busy={deleting}
        failed={deleteFailed}
        onCancel={() => setTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
