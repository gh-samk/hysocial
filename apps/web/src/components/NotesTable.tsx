import { useEffect, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatNoteTime } from "../lib/format.ts";
import { noteHref } from "../lib/notes.ts";
import type { NoteData, NotePage } from "../lib/notes.ts";
import type { Visibility } from "../lib/media.ts";
import { Chip, DeleteDialog, DraftPill } from "./MediaParts.tsx";
import NoteComposer from "./NoteComposer.tsx";
import { Icon, IconBtn, IconLink, Notice, Spinner, useToast } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  /** Seite 1 der Verwaltungsliste; null, wenn der Abruf scheiterte. */
  initial: NotePage | null;
  /** ?open=compose: der Editor öffnet beim Laden (Schnellaktion der Übersicht). */
  openCompose?: boolean;
};

type Ask = { kind: "delete" | "discard" | "publish"; note: NoteData };

const excerpt = (body: string) => (body.length > 40 ? `${body.slice(0, 40)}…` : body);

/** Verwaltung der Tweets: Tabelle ab 1024, darunter Kartenliste; Schreiben und Bearbeiten als Modal (Sheet). */
export default function NotesTable({ locale, csrf, initial, openCompose }: Props) {
  const t = createT(locale);
  const [list, setList] = useState<NoteData[]>(initial?.items ?? []);
  const [cursor, setCursor] = useState(initial?.nextCursor ?? null);
  const [failed, setFailed] = useState(initial === null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [editing, setEditing] = useState<NoteData | "new" | null>(openCompose ? "new" : null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [askFailed, setAskFailed] = useState(false);
  const [toast, say] = useToast();

  const expired = () => location.assign(`/login?lang=${locale}&status=expired`);
  const name = (n: NoteData) => excerpt(n.body);

  // ?open=compose nach dem Öffnen aus der Adresse nehmen, damit ein Neuladen den Editor nicht erneut öffnet.
  useEffect(() => {
    if (openCompose) history.replaceState(null, "", location.pathname + `?lang=${locale}`);
  }, [openCompose, locale]);

  async function more() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    const r = await post<NotePage>(
      `/api/notes?cursor=${encodeURIComponent(cursor)}`,
      undefined,
      undefined,
      "GET",
    );
    setLoadingMore(false);
    if (r.status === 401) return expired();
    if (r.status !== 200) return setFailed(true);
    setList((l) => [...l, ...r.data.items.filter((n) => !l.some((x) => x.id === n.id))]);
    setCursor(r.data.nextCursor);
  }

  async function copy(n: NoteData) {
    try {
      await navigator.clipboard.writeText(`${location.origin}/n/${n.publicId}`);
      say(t("visibility.linkCopied"));
    } catch {
      say(t("visibility.linkCopyFailed"));
    }
  }

  async function confirm() {
    if (!ask || busy) return;
    setBusy(true);
    setAskFailed(false);
    const { kind, note } = ask;
    const r =
      kind === "publish"
        ? await post<NoteData>(`/api/notes/${note.id}`, { visibility: "public" }, csrf, "PATCH")
        : await post(`/api/notes/${note.id}`, undefined, csrf, "DELETE");
    setBusy(false);
    if (r.status === 401) return expired();
    const done = kind === "publish" ? r.status === 200 : r.status === 204 || r.status === 404;
    if (!done) return setAskFailed(true);
    setList((l) =>
      kind === "publish"
        ? l.map((x) => (x.id === note.id ? { ...x, ...(r.data as NoteData), draft: false } : x))
        : l.filter((x) => x.id !== note.id),
    );
    say(
      t(kind === "delete" ? "notes.deleted" : kind === "discard" ? "ai.discarded" : "ai.published"),
    );
    setAsk(null);
  }

  const saved = (n: NoteData) => {
    const isNew = editing === "new";
    setList((l) => (isNew ? [n, ...l] : l.map((x) => (x.id === n.id ? n : x))));
    say(t(isNew ? "composer.published" : "prefs.saved"));
  };

  const actions = (n: NoteData) => {
    const open = n.visibility !== "private";
    return (
      <div className="rowacts">
        <IconBtn
          icon={n.draft ? "eye" : "pencil"}
          label={n.draft ? t("ai.review") : t("notes.edit")}
          onClick={() => setEditing(n)}
        />
        <IconLink
          icon="externalLink"
          label={t("media.rowView")}
          href={noteHref(n.publicId, locale)}
          disabled={!open}
        />
        {n.draft ? (
          <IconBtn
            icon="worldUpload"
            label={t("ai.publish")}
            onClick={() => (setAskFailed(false), setAsk({ kind: "publish", note: n }))}
          />
        ) : (
          <IconBtn
            icon="link"
            label={t("visibility.copyLink")}
            disabled={!open}
            onClick={() => void copy(n)}
          />
        )}
        <IconBtn
          icon="trash"
          danger
          label={n.draft ? t("ai.discard") : t("notes.delete")}
          onClick={() => (
            setAskFailed(false),
            setAsk({ kind: n.draft ? "discard" : "delete", note: n })
          )}
        />
      </div>
    );
  };
  const pill = (n: NoteData) =>
    n.draft ? <DraftPill t={t} /> : <Chip kind={(n.visibility ?? "public") as Visibility} t={t} />;
  const when = (n: NoteData) => {
    return (
      <time dateTime={n.createdAt} suppressHydrationWarning>
        {formatNoteTime(n.createdAt, locale)}
      </time>
    );
  };

  return (
    <div>
      <div className="phead">
        <div className="ttl">
          <h1>
            <Icon name="note" size={24} />
            {t("adminNav.notes")}
          </h1>
        </div>
        <div className="acts">
          <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>
            <Icon name="add" size={24} />
            {t("composer.title")}
          </button>
        </div>
      </div>

      {failed && (
        <Notice kind="danger">
          <p>{t("notes.error")}</p>
          <a href={`/admin/notes?lang=${locale}`}>{t("app.retry")}</a>
        </Notice>
      )}

      {!failed && list.length === 0 && (
        <div className="empty">
          <Icon name="note" size={24} />
          <h2>{t("notes.emptyTitle")}</h2>
          <p>{t("notes.emptyBody")}</p>
          <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>
            <Icon name="add" size={24} />
            {t("composer.title")}
          </button>
        </div>
      )}

      {list.length > 0 && (
        <>
          <div className="panel flush only-tbl">
            <div className="tbl-wrap">
              <table className="tbl">
                <caption className="visually-hidden">{t("notes.listLabel")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("notes.colText")}</th>
                    <th scope="col">{t("media.colDate")}</th>
                    <th scope="col">{t("media.colStatus")}</th>
                    <th scope="col" className="r">
                      {t("media.colActions")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((n) => (
                    <tr key={n.id ?? n.publicId}>
                      <td className="t wide">
                        <span className="clamp2">{n.body}</span>
                      </td>
                      <td className="num nowrap">{when(n)}</td>
                      <td>{pill(n)}</td>
                      <td className="a r">{actions(n)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <ul className="rows cards panel" aria-label={t("notes.listLabel")}>
            {list.map((n) => (
              <li key={n.id ?? n.publicId}>
                <span className="th">
                  <Icon name="note" />
                </span>
                <div>
                  <span className="clamp2 strong">{n.body}</span>
                  <span className="m num">{when(n)}</span>
                  <div className="pillrow">{pill(n)}</div>
                </div>
                {actions(n)}
              </li>
            ))}
          </ul>
        </>
      )}

      {cursor && (
        <button
          type="button"
          className="btn btn-secondary"
          aria-busy={loadingMore || undefined}
          onClick={() => void more()}
        >
          {loadingMore && <Spinner />}
          {t("notes.loadMore")}
        </button>
      )}

      {editing && (
        <NoteComposer
          locale={locale}
          csrf={csrf}
          note={editing === "new" ? undefined : editing}
          onSaved={saved}
          onClose={() => setEditing(null)}
        />
      )}
      <DeleteDialog
        t={t}
        scope={ask?.kind === "delete" ? "note" : (ask?.kind ?? "note")}
        open={ask !== null}
        title={ask ? name(ask.note) : ""}
        busy={busy}
        failed={askFailed}
        onCancel={() => setAsk(null)}
        onConfirm={confirm}
      />
      {toast}
    </div>
  );
}
