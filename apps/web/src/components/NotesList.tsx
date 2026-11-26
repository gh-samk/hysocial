import { useEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatNoteTime } from "../lib/format.ts";
import { noteHref } from "../lib/notes.ts";
import type { NoteData, NotePage } from "../lib/notes.ts";
import NoteComposer from "./NoteComposer.tsx";
import ShareButton from "./ShareButton.tsx";
import { Sheet } from "./Sheet.tsx";
import { Icon, Notice } from "./ui.tsx";

type Props = {
  locale: Locale;
  items: NoteData[];
  nextCursor: string | null;
  /** Seite, die ?cursor= versteht (Weg ohne JS), und API-Pfad der Liste. */
  pagePath: string;
  apiPath: string;
  name: string;
  avatarUrl: string | null;
  origin: string;
  /** Nur für den eingeloggten Besitzer: schreiben (und mit manage bearbeiten, löschen). */
  csrf?: string;
  manage?: boolean;
};

/** Gedanken-Liste im Threads-Stil mit Nachladen (Beobachter, sonst Link) und für den Besitzer Schreiben, Bearbeiten, Löschen. */
export default function NotesList(props: Props) {
  const { locale, name, avatarUrl, origin, csrf, manage } = props;
  const t = createT(locale);
  const [list, setList] = useState(props.items);
  const [cursor, setCursor] = useState(props.nextCursor);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<NoteData | "new" | null>(null);
  const [deleting, setDeleting] = useState<NoteData | null>(null);
  const [delFailed, setDelFailed] = useState(false);
  const [said, setSaid] = useState("");
  const sentinel = useRef<HTMLDivElement>(null);
  const more = useRef(async () => {});

  more.current = async () => {
    if (!cursor || busy) return;
    setBusy(true);
    setFailed(false);
    const r = await post<NotePage>(
      `${props.apiPath}?cursor=${encodeURIComponent(cursor)}`,
      undefined,
      undefined,
      "GET",
    );
    setBusy(false);
    if (r.status !== 200) return setFailed(true);
    setList((l) => [
      ...l,
      ...r.data.items.filter((n) => !l.some((x) => x.publicId === n.publicId)),
    ]);
    setCursor(r.data.nextCursor);
  };

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || failed || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && void more.current(), {
      rootMargin: "400px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [cursor, failed, list.length]);

  const saved = (n: NoteData) => {
    const isNew = editing === "new";
    setList((l) => (isNew ? [n, ...l] : l.map((x) => (x.publicId === n.publicId ? n : x))));
    setSaid(t(isNew ? "composer.published" : "prefs.saved"));
  };

  async function remove(n: NoteData) {
    setDelFailed(false);
    const r = await post(`/api/notes/${n.id}`, undefined, csrf, "DELETE");
    if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
    if (r.status !== 204 && r.status !== 404) return setDelFailed(true);
    setList((l) => l.filter((x) => x.publicId !== n.publicId));
    setSaid(t("notes.deleted"));
    setDeleting(null);
    setTimeout(() => document.getElementById("main")?.focus(), 0); // der Auslöser ist weg: Fokus nicht verlieren
  }

  return (
    <>
      {csrf && (
        <button type="button" className="compose-pill" onClick={() => setEditing("new")}>
          <Icon name="note" size={24} />
          {t("composer.placeholder")}
        </button>
      )}
      <p className="visually-hidden" role="status">
        {said}
      </p>
      {list.length === 0 ? (
        <div className="notes-empty">
          <h2>{t("notes.emptyTitle")}</h2>
          <p>{t("notes.emptyBody")}</p>
        </div>
      ) : (
        <ul className="notes" aria-label={t("notes.listLabel")}>
          {list.map((n) => {
            const date = formatNoteTime(n.createdAt, locale);
            const hint =
              n.visibility === "unlisted"
                ? t("notes.unlistedHint")
                : n.visibility === "private"
                  ? t("visibility.private")
                  : null;
            return (
              <li key={n.publicId} className="note-row" aria-label={t("notes.rowLabel", { date })}>
                {avatarUrl ? (
                  <img className="avatar" src={avatarUrl} alt="" width="32" height="32" />
                ) : (
                  <span className="avatar avatar-initial" aria-hidden="true">
                    {[...name][0]?.toUpperCase()}
                  </span>
                )}
                <div className="note-main">
                  <div className="note-meta">
                    <b>{name}</b>
                    <a href={noteHref(n.publicId, locale)}>
                      <time dateTime={n.createdAt}>{date}</time>
                    </a>
                  </div>
                  {hint && <p className="note-hint">{hint}</p>}
                  <p className="note-text">{n.body}</p>
                  <div className="note-actions">
                    <ShareButton
                      locale={locale}
                      url={`${origin}/n/${n.publicId}`}
                      title={n.body}
                      className="icon-btn"
                    />
                    {manage && n.id && (
                      <>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => setEditing(n)}
                        >
                          {t("notes.edit")}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => (setDelFailed(false), setDeleting(n))}
                        >
                          {t("notes.delete")}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {failed && (
        <Notice kind="danger">
          <p>{t("notes.error")}</p>
        </Notice>
      )}
      {cursor ? (
        <div ref={sentinel} className="notes-more">
          <a
            className="btn"
            href={`${props.pagePath}?${new URLSearchParams({ cursor, lang: locale })}`}
            aria-busy={busy || undefined}
            onClick={(e) => (e.preventDefault(), void more.current())}
          >
            {t("notes.loadMore")}
          </a>
        </div>
      ) : (
        list.length > 0 && <p className="end-note">{t("notes.end")}</p>
      )}
      {csrf && editing && (
        <NoteComposer
          locale={locale}
          csrf={csrf}
          note={editing === "new" ? undefined : editing}
          onSaved={saved}
          onClose={() => setEditing(null)}
        />
      )}
      {deleting && (
        <Sheet locale={locale} title={t("notes.deleteTitle")} onClose={() => setDeleting(null)}>
          <p>{t("notes.deleteBody")}</p>
          {delFailed && (
            <Notice kind="danger">
              <p>{t("errors.server")}</p>
            </Notice>
          )}
          <div className="actions">
            <button type="button" className="btn btn-danger" onClick={() => void remove(deleting)}>
              {t("notes.deleteConfirm")}
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}
