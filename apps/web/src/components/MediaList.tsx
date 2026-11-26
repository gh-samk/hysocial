import { useEffect, useRef, useState } from "react";
import { createT, type Key, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatDate } from "../lib/format.ts";
import {
  LIST_STATUSES,
  NO_FILTER,
  canRetryProcessing,
  errorKey,
  isFiltered,
  listStatusKey,
  listUrl,
  mergeFirstPage,
  shouldPoll,
  typeKey,
  type ListFilter,
  type MediaItem,
  type MediaPage,
  type MediaType,
} from "../lib/media.ts";
import { messageFor } from "../lib/outcome.ts";
import { usePoll } from "../lib/usePoll.ts";
import FilterChips, { type Chip as FilterChip } from "./FilterChips.tsx";
import { Chip, DeleteDialog, DraftPill, MediaThumb } from "./MediaParts.tsx";
import { Icon, IconBtn, IconLink, Notice, Spinner, useToast } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  /** Seite 1 vom Server; null, wenn der Abruf dort scheiterte. */
  initial: MediaPage | null;
  /** Kommt von der Weiterleitung nach dem Löschen auf der Bearbeiten-Seite. */
  deleted?: boolean;
  /** Startfilter "Entwurf von KI" (?ai=1, Link vom Dashboard). */
  ai?: boolean;
};

type Ask =
  | { kind: "delete" | "discard" | "publish"; item: MediaItem }
  | { kind: "bulkPublish" | "bulkDiscard" };

const EMPTY: MediaPage = { items: [], nextCursor: null };
const TYPES: (Omit<FilterChip<MediaType | "">, "label"> & { label: Key })[] = [
  { key: "", icon: "grid", label: "media.filterAll" },
  { key: "image", icon: "image", label: "media.typeImages" },
  { key: "reel", icon: "reel", label: "media.typeReels" },
  { key: "video", icon: "video", label: "media.typeVideos" },
  { key: "podcast", icon: "podcast", label: "media.typePodcasts" },
];

export default function MediaList({ locale, csrf, initial, deleted, ai }: Props) {
  const t = createT(locale);
  const [page, setPage] = useState<MediaPage>(initial ?? EMPTY);
  const [filter, setFilter] = useState<ListFilter>({ ...NO_FILTER, ai: ai === true });
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(ai === true && initial !== null);
  const [slow, setSlow] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(initial === null);
  const [moreFailed, setMoreFailed] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [retryFailed, setRetryFailed] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [askFailed, setAskFailed] = useState(false);
  const [toast, say] = useToast();
  const request = useRef(0); // nur die jüngste Antwort zählt (Filterwechsel während einer Abfrage)

  const get = (path: string) => post<MediaPage>(path, undefined, undefined, "GET");
  const expired = () => location.assign(`/login?lang=${locale}&status=expired`);
  const titleOf = (i: MediaItem) => i.title || t("media.untitled");
  const typeChips = TYPES.map((c) => ({ ...c, label: t(c.label) }));

  // Ladehinweis erst nach 300 ms: kurze Abfragen flackern nicht.
  useEffect(() => {
    if (!loading) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), 300);
    return () => clearTimeout(timer);
  }, [loading]);

  useEffect(() => {
    if (deleted) say(t("media.deleted"));
    // einmalig nach der Weiterleitung
  }, []);

  async function reload(f = filter) {
    const mine = ++request.current;
    setLoading(true);
    setFailed(false);
    const r = await get(listUrl(f));
    if (mine !== request.current) return;
    setLoading(false);
    if (r.status === 401) return expired();
    if (r.status === 200) {
      setPage(r.data);
      setMoreFailed(false);
    } else setFailed(true);
  }

  // Der Startfilter aus dem Dashboard-Link lädt die gefilterte Liste (die Seite lieferte die ungefilterte).
  useEffect(() => {
    if (ai) void reload();
    // einmalig
  }, []);

  // Suche ohne Knopf: nach kurzer Tipppause, Enter sendet sofort.
  useEffect(() => {
    if (q.trim() === filter.q.trim()) return;
    const id = setTimeout(() => apply({ q }), 350);
    return () => clearTimeout(id);
    // apply liest den aktuellen Filter
  }, [q]);

  function apply(patch: Partial<ListFilter>) {
    const next = { ...filter, ...patch };
    setFilter(next);
    void reload(next);
  }

  async function more() {
    if (loadingMore || !page.nextCursor) return;
    setLoadingMore(true);
    setMoreFailed(false);
    const mine = request.current;
    const r = await get(listUrl(filter, page.nextCursor));
    setLoadingMore(false);
    if (mine !== request.current) return;
    if (r.status === 401) return expired();
    if (r.status !== 200) return setMoreFailed(true);
    setPage((p) => ({ ...p, items: [...p.items, ...r.data.items], nextCursor: r.data.nextCursor }));
  }

  // Aktualisierung nur solange etwas verarbeitet wird; Fehler im Hintergrund bleiben still.
  const polling = !failed && shouldPoll(page.items);
  const refresh = async () => {
    const mine = request.current;
    const r = await get(listUrl(filter));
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

  async function copy(item: MediaItem) {
    try {
      await navigator.clipboard.writeText(`${location.origin}/p/${item.publicId}`);
      say(t("visibility.linkCopied"));
    } catch {
      say(t("visibility.linkCopyFailed"));
    }
  }

  /** Eine Aktion mit Rückfrage; bei Fehler bleibt der Dialog offen und meldet es. */
  async function confirm() {
    if (!ask || busy) return;
    setBusy(true);
    setAskFailed(false);
    let done: boolean;
    if (!("item" in ask)) {
      const r = await post(
        "/api/media/bulk",
        { action: ask.kind === "bulkPublish" ? "publish" : "discard", all: true },
        csrf,
      );
      if (r.status === 401) return expired();
      done = r.status === 200;
      if (done) await reload();
    } else {
      const { kind, item } = ask;
      const r =
        kind === "publish"
          ? await post<MediaItem>(`/api/media/${item.id}`, { visibility: "public" }, csrf, "PATCH")
          : await post(`/api/media/${item.id}`, undefined, csrf, "DELETE");
      if (r.status === 401) return expired();
      done = kind === "publish" ? r.status === 200 : r.status === 204 || r.status === 404; // 404: schon weg, auch gut
      if (done) {
        const was = item.draft;
        setPage((p) => ({
          ...p,
          draftCount: Math.max(0, (p.draftCount ?? 0) - (was ? 1 : 0)),
          items:
            kind === "publish"
              ? p.items.map((i) =>
                  i.id === item.id ? { ...i, visibility: "public", draft: false } : i,
                )
              : p.items.filter((i) => i.id !== item.id),
        }));
      }
    }
    setBusy(false);
    if (!done) return setAskFailed(true);
    say(
      t(
        ask.kind === "delete"
          ? "media.deleted"
          : ask.kind === "discard" || ask.kind === "bulkDiscard"
            ? "ai.discarded"
            : "ai.published",
      ),
    );
    setAsk(null);
  }

  const drafts = page.draftCount ?? 0;
  const items = page.items;
  const filtered = isFiltered(filter);

  const actions = (i: MediaItem) => {
    const edit = `/admin/media/${i.id}?lang=${locale}`;
    const name = titleOf(i);
    return i.draft ? (
      <div className="rowacts">
        <IconLink icon="eye" label={t("ai.review")} href={edit} />
        <IconLink icon="pencil" label={t("media.editAria", { title: name })} href={edit} />
        <IconBtn
          icon="worldUpload"
          label={t("ai.publish")}
          onClick={() => (setAskFailed(false), setAsk({ kind: "publish", item: i }))}
        />
        <IconBtn
          icon="trash"
          danger
          label={t("ai.discard")}
          onClick={() => (setAskFailed(false), setAsk({ kind: "discard", item: i }))}
        />
      </div>
    ) : (
      <div className="rowacts">
        <IconLink icon="pencil" label={t("media.editAria", { title: name })} href={edit} />
        <IconLink
          icon="externalLink"
          label={t("media.viewAria", { title: name })}
          href={`/p/${i.publicId}`}
          disabled={i.status !== "ready"}
        />
        {i.status === "failed" && canRetryProcessing(i.error) ? (
          <IconBtn
            icon="replay"
            label={t("media.retry")}
            aria-busy={retrying === i.id || undefined}
            onClick={() => retrying === null && void retry(i)}
          />
        ) : (
          <IconBtn
            icon="link"
            label={t("visibility.copyLink")}
            disabled={i.status !== "ready"}
            onClick={() => void copy(i)}
          />
        )}
        <IconBtn
          icon="trash"
          danger
          label={t("media.deleteAria", { title: name })}
          onClick={() => (setAskFailed(false), setAsk({ kind: "delete", item: i }))}
        />
      </div>
    );
  };

  const statePill = (i: MediaItem) => {
    const kind = i.status === "ready" ? i.visibility : i.status;
    return i.draft ? <DraftPill t={t} /> : <Chip kind={kind} t={t} />;
  };
  const note = (i: MediaItem) => (
    <>
      {i.status === "failed" && (
        <span className="m bad">
          <Icon name="warning" size={16} />
          {t(errorKey(i.error))}
        </span>
      )}
      {i.status === "processing" && <span className="m">{t("media.statusProcessingHint")}</span>}
    </>
  );
  const thumb = (i: MediaItem) => {
    return (
      <MediaThumb
        type={i.type}
        previewUrl={i.previewUrl}
        fromAi={i.createdVia === "ai"}
        aiLabel={t("ai.fromAi")}
      />
    );
  };
  const when = (i: MediaItem) => {
    return (
      <time dateTime={i.createdAt} suppressHydrationWarning>
        {formatDate(i.createdAt, locale)}
      </time>
    );
  };

  return (
    <div aria-busy={loading || undefined}>
      <div className="phead">
        <div className="ttl">
          <h1>
            <Icon name="stack" size={24} />
            {t("adminNav.posts")}
          </h1>
        </div>
        <div className="acts">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => window.dispatchEvent(new Event("hysocial:new"))}
          >
            <Icon name="add" size={24} />
            {t("adminBar.new")}
          </button>
        </div>
      </div>

      <div className="toolbar">
        {drafts > 0 || filter.ai ? (
          <div className="segment" role="group" aria-label={t("ai.filterDrafts")}>
            <button
              type="button"
              aria-pressed={filter.ai}
              onClick={() => apply({ ai: !filter.ai })}
            >
              <Icon name="robot" size={24} />
              {t("ai.filterDrafts")} ({drafts})
            </button>
          </div>
        ) : null}
        <FilterChips
          items={typeChips}
          value={filter.type}
          label={t("media.filterType")}
          onChange={(type) => apply({ type })}
        />
        <select
          className="input"
          aria-label={t("media.filterStatus")}
          value={filter.status}
          onChange={(e) => apply({ status: e.target.value as ListFilter["status"] })}
        >
          <option value="">{t("media.filterAll")}</option>
          {LIST_STATUSES.map((v) => (
            <option key={v} value={v}>
              {t(listStatusKey(v))}
            </option>
          ))}
        </select>
        <form
          className="grow"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim() !== filter.q.trim()) apply({ q });
          }}
        >
          <div className="input-wrap">
            <Icon name="search" size={24} />
            <input
              className="input"
              type="search"
              name="q"
              value={q}
              maxLength={100}
              placeholder={t("list.searchPlaceholder")}
              aria-label={t("list.searchPlaceholder")}
              enterKeyHint="search"
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </form>
      </div>

      {filter.ai && drafts > 0 && (
        <div className="toolbar" role="group" aria-label={t("ai.filterDrafts")}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => (setAskFailed(false), setAsk({ kind: "bulkPublish" }))}
          >
            <Icon name="worldUpload" size={24} />
            {t("ai.bulkPublish")}
          </button>
          <button
            type="button"
            className="btn btn-danger outline"
            onClick={() => (setAskFailed(false), setAsk({ kind: "bulkDiscard" }))}
          >
            <Icon name="trash" size={24} />
            {t("ai.bulkDiscard")}
          </button>
        </div>
      )}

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

      {!failed && items.length === 0 && !loading && (
        <div className="empty">
          <Icon name="stack" size={24} />
          {filtered ? (
            <>
              <h2>
                {filter.ai && !filter.type && !filter.status && !filter.q
                  ? t("ai.draftsOnly")
                  : t("media.emptyFiltered")}
              </h2>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setQ("");
                  setFilter(NO_FILTER);
                  void reload(NO_FILTER);
                }}
              >
                {t("media.emptyFilteredReset")}
              </button>
            </>
          ) : (
            <>
              <h2>{t("media.emptyTitle")}</h2>
              <p>{t("media.emptyBody")}</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => window.dispatchEvent(new Event("hysocial:new"))}
              >
                <Icon name="add" size={24} />
                {t("adminBar.new")}
              </button>
            </>
          )}
        </div>
      )}

      {items.length > 0 && (
        <>
          <div className="panel flush only-tbl">
            <div className="tbl-wrap">
              <table className="tbl">
                <caption className="visually-hidden">{t("media.listLabel")}</caption>
                <thead>
                  <tr>
                    <th scope="col" className="thc">
                      <span className="visually-hidden">{t("media.previewTitle")}</span>
                    </th>
                    <th scope="col">{t("media.colTitle")}</th>
                    <th scope="col">{t("media.colStatus")}</th>
                    <th scope="col">{t("media.colDate")}</th>
                    <th scope="col" className="r">
                      {t("media.colActions")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((i) => (
                    <tr key={i.id}>
                      <td>{thumb(i)}</td>
                      <td className="t">
                        <b className={i.title ? undefined : "muted"}>{titleOf(i)}</b>
                        <span className="m">
                          <Icon name={i.type} size={16} />
                          {t(typeKey(i.type))}
                        </span>
                        {note(i)}
                      </td>
                      <td>{statePill(i)}</td>
                      <td className="num">{when(i)}</td>
                      <td className="a r">{actions(i)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <ul className="rows cards panel" aria-label={t("media.listLabel")}>
            {items.map((i) => (
              <li key={i.id}>
                {thumb(i)}
                <div>
                  <b className={i.title ? undefined : "muted"}>{titleOf(i)}</b>
                  <span className="m">
                    <Icon name={i.type} size={16} />
                    {t(typeKey(i.type))}
                    <span aria-hidden="true">·</span>
                    {when(i)}
                  </span>
                  {note(i)}
                  <div className="pillrow">{statePill(i)}</div>
                </div>
                {actions(i)}
              </li>
            ))}
          </ul>
          {!page.nextCursor && (
            <p className="endnote">
              {t("list.count", { shown: items.length, total: items.length })}
            </p>
          )}
        </>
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
        scope={!ask || ask.kind === "delete" ? "media" : ask.kind}
        params={{ n: drafts }}
        open={ask !== null}
        title={ask && "item" in ask ? titleOf(ask.item) : ""}
        busy={busy}
        failed={askFailed}
        onCancel={() => setAsk(null)}
        onConfirm={confirm}
      />
      {toast}
    </div>
  );
}
