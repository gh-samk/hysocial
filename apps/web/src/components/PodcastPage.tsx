import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatDate, formatDuration } from "../lib/format.ts";
import { feedApiUrl } from "../lib/home.ts";
import { toStream, type PodcastItem, type StreamPage } from "../lib/stream.ts";
import AudioPlayer from "./AudioPlayer.tsx";
import ShareButton from "./ShareButton.tsx";
import { Icon, Notice } from "./ui.tsx";

const podcasts = (page: StreamPage) =>
  page.items.map(toStream).filter((i): i is PodcastItem => i?.type === "podcast");

/**
 * Podcast-Seite: Podcast-Cover 1:1, darunter die Folgen mit eigenem Cover 1:1 (das Cover ist serverseitig aufgelöst,
 * ohne eigenes Bild das Podcast-Cover). Ein Tipp auf Start öffnet den Player unter der Folge und startet sie; es ist
 * immer nur ein Player offen. /podcast/<id> öffnet die Folge, ohne zu starten.
 */
export default function PodcastPage({
  locale,
  title,
  description,
  coverUrl,
  episodes,
  nextCursor,
  openId,
  shareUrl,
}: {
  locale: Locale;
  title: string;
  description: string | null;
  coverUrl: string | null;
  episodes: PodcastItem[];
  nextCursor: string | null;
  openId: string | null;
  shareUrl: string;
}) {
  const t = createT(locale);
  const [list, setList] = useState(episodes);
  const [cursor, setCursor] = useState(nextCursor);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(openId);
  const [started, setStarted] = useState(false);
  const [rate, setRate] = useState(1);
  const sentinel = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (openId)
      root.current
        ?.querySelector(`[data-id="${CSS.escape(openId)}"]`)
        ?.scrollIntoView({ block: "center" });
  }, []);
  // Nach dem Start springt der Fokus auf Start/Pause der geöffneten Folge.
  useEffect(() => {
    if (started) root.current?.querySelector<HTMLElement>(".ep[data-open=true] .apb-main")?.focus();
  }, [open, started]);

  async function more() {
    if (busy || !cursor) return;
    setBusy(true);
    setFailed(false);
    const r = await post<StreamPage>(feedApiUrl("podcast", cursor), undefined, undefined, "GET");
    setBusy(false);
    if (r.status !== 200) return setFailed(true);
    setList((l) => [...l, ...podcasts(r.data)]);
    setCursor(r.data.nextCursor);
  }
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || busy || failed) return;
    const io = new IntersectionObserver((e) => e[0]?.isIntersecting && void more(), {
      rootMargin: "0px 0px 150% 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [cursor, busy, failed]);

  const cover = (src: string | null, cls: string, alt: string, size: number) => {
    if (src) {
      return (
        <img className={cls} src={src} alt={alt} width={size} height={size} decoding="async" />
      );
    }
    return (
      <span className={`${cls} ${cls}-none`} aria-hidden="true">
        <Icon name="headphones" size={24} />
      </span>
    );
  };

  return (
    <div className="narrow podpage" ref={root}>
      <a className="backlink" href={`/?lang=${locale}`}>
        <Icon name="back" size={24} />
        {t("podcast.backTo")}
      </a>
      <header className="pod-head">
        {coverUrl && (
          <img
            className="pod-cover-lg"
            src={coverUrl}
            alt={t("podcast.coverAlt", { title })}
            width="288"
            height="288"
            decoding="async"
          />
        )}
        <div className="pod-head-main">
          <h1>{title}</h1>
          {description && <p>{description}</p>}
          <ShareButton
            locale={locale}
            url={shareUrl}
            title={title}
            className="icon-btn icon-btn-quiet"
          />
        </div>
      </header>
      {list.length > 0 ? (
        <>
          <h2 className="group-title">{t("podcast.episodesTitle")}</h2>
          <ul className="eps" aria-label={t("podcast.episodesLabel")}>
            {list.map((ep) => {
              const name = ep.title || t("media.untitled");
              return (
                <li key={ep.id} className="ep" data-id={ep.id} data-open={open === ep.id}>
                  <div className="ep-head">
                    {cover(
                      ep.coverUrl,
                      "ep-cover",
                      t("podcast.episodeCoverAlt", { title: name }),
                      56,
                    )}
                    <div className="ep-main">
                      <h3>{name}</h3>
                      <p>
                        <time dateTime={ep.date}>{formatDate(ep.date, locale)}</time>
                        {ep.durationMs !== null && (
                          <>
                            {" · "}
                            <span className="tnum">{formatDuration(ep.durationMs)}</span>
                          </>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="apb ep-play"
                      aria-label={t("podcast.playEpisode", { title: name })}
                      onClick={() => {
                        setOpen(ep.id);
                        setStarted(true);
                      }}
                    >
                      <Icon name="play" size={24} filled />
                    </button>
                  </div>
                  {open === ep.id && (
                    <div className="ep-player">
                      <AudioPlayer
                        locale={locale}
                        title={name}
                        src={ep.src}
                        durationMs={ep.durationMs}
                        rate={rate}
                        onRate={setRate}
                        autoStart={started}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {failed && (
            <Notice kind="danger">
              <p>{t("mosaic.loadMoreError")}</p>
              <button type="button" className="btn btn-secondary" onClick={() => void more()}>
                {t("app.retry")}
              </button>
            </Notice>
          )}
          {cursor && !failed && <div ref={sentinel} aria-hidden="true" />}
          {cursor && (
            <noscript>
              <p className="end-note">
                <a
                  className="btn btn-secondary"
                  href={`?cursor=${encodeURIComponent(cursor)}&lang=${locale}`}
                >
                  {t("mosaic.loadMore")}
                </a>
              </p>
            </noscript>
          )}
          {!cursor && <p className="end-note">{t("podcast.end")}</p>}
        </>
      ) : (
        <div className="state">
          <h2>{t("podcast.emptyTitle")}</h2>
          <p>{t("podcast.emptyBody")}</p>
        </div>
      )}
    </div>
  );
}
