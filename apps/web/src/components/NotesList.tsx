import { useEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatNoteTime } from "../lib/format.ts";
import { noteHref } from "../lib/notes.ts";
import type { NoteData, NotePage } from "../lib/notes.ts";
import AvatarImg from "./AvatarImg.tsx";
import NoteComposer from "./NoteComposer.tsx";
import ShareButton from "./ShareButton.tsx";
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
  /** Nur für den eingeloggten Besitzer: schreiben. Bearbeiten und Löschen liegen in der Verwaltung (NotesTable). */
  csrf?: string;
};

/** Tweet-Liste im Threads-Stil mit Nachladen (Beobachter, sonst Link) und für den Besitzer Schreiben. */
export default function NotesList(props: Props) {
  const { locale, name, avatarUrl, origin, csrf } = props;
  const t = createT(locale);
  const [list, setList] = useState(props.items);
  const [cursor, setCursor] = useState(props.nextCursor);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [composing, setComposing] = useState(false);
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
    setList((l) => [n, ...l]);
    setSaid(t("composer.published"));
  };

  return (
    <>
      {csrf && (
        <button type="button" className="compose-pill" onClick={() => setComposing(true)}>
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
              <li
                key={n.publicId}
                className="post"
                data-type="note"
                aria-label={t("notes.rowLabel", { date })}
              >
                <div className="byline">
                  <AvatarImg url={avatarUrl} name={name} />
                  <b>{name}</b>
                </div>
                {hint && <p className="note-hint post-hint">{hint}</p>}
                <p className="post-text">{n.body}</p>
                <div className="actionrow">
                  <a href={noteHref(n.publicId, locale)}>
                    <time dateTime={n.createdAt}>{date}</time>
                  </a>
                  <div className="acts">
                    <ShareButton locale={locale} url={`${origin}/n/${n.publicId}`} title={n.body} />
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
      {csrf && composing && (
        <NoteComposer
          locale={locale}
          csrf={csrf}
          onSaved={saved}
          onClose={() => setComposing(false)}
        />
      )}
    </>
  );
}
