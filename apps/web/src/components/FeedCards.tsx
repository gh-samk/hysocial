import { createT, type Locale } from "@hysocial/i18n";
import { formatDate, formatDuration, formatNoteTime } from "../lib/format.ts";
import { noteHref } from "../lib/notes.ts";
import type { ImageItem, NoteItem, PodcastItem } from "../lib/stream.ts";
import AudioPlayer from "./AudioPlayer.tsx";
import ShareButton from "./ShareButton.tsx";
import { Icon } from "./ui.tsx";

/** Bild-Karte: 4:3, Titel, Beschreibung, Datum und Teilen. */
export function ImageCard({
  locale,
  item,
  shareUrl,
}: {
  locale: Locale;
  item: ImageItem;
  shareUrl: string;
}) {
  const t = createT(locale);
  const title = item.title || t("media.untitled");
  return (
    <article className="fcard" data-id={item.id} data-step="" aria-label={title}>
      <img
        className="full"
        src={item.src}
        alt={title}
        width={item.width ?? undefined}
        height={item.height ?? undefined}
        loading="lazy"
        decoding="async"
      />
      <div className="card-body">
        {item.title && <h2>{item.title}</h2>}
        {item.description && <p>{item.description}</p>}
      </div>
      <div className="card-row">
        <time dateTime={item.date}>{formatDate(item.date, locale)}</time>
        <ShareButton locale={locale} url={shareUrl} title={title} className="icon-btn" />
      </div>
    </article>
  );
}

/** Gedanke im Stil von Threads; das Datum führt zur Einzelseite /n/<id>. */
export function NoteCard({
  locale,
  item,
  name,
  avatarUrl,
  shareUrl,
}: {
  locale: Locale;
  item: NoteItem;
  name: string;
  avatarUrl: string | null;
  shareUrl: string;
}) {
  const t = createT(locale);
  const date = formatNoteTime(item.date, locale);
  return (
    <article
      className="fcard"
      data-id={item.id}
      data-step=""
      aria-label={t("notes.rowLabel", { date })}
    >
      <div className="note-row">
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
            <a href={noteHref(item.id, locale)}>
              <time dateTime={item.date}>{date}</time>
            </a>
          </div>
          <p className="note-text">{item.text}</p>
          <div className="note-actions">
            <ShareButton locale={locale} url={shareUrl} title={item.text} className="icon-btn" />
          </div>
        </div>
      </div>
    </article>
  );
}

/** Podcast-Karte: Cover 1:1, Titel, Link zur Podcast-Seite und der volle Player. Audio startet nur per Tippen. */
export function PodcastCard({
  locale,
  item,
  rate,
  onRate,
}: {
  locale: Locale;
  item: PodcastItem;
  rate: number;
  onRate: (rate: number) => void;
}) {
  const t = createT(locale);
  const title = item.title || t("media.untitled");
  return (
    <article className="fcard podcard" data-id={item.id} data-step="" aria-label={title}>
      <div className="pod">
        {item.coverUrl ? (
          <img
            className="pod-cover"
            src={item.coverUrl}
            alt=""
            width="80"
            height="80"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <span className="pod-cover pod-cover-none" aria-hidden="true">
            <Icon name="headphones" size={32} />
          </span>
        )}
        <div className="pod-main">
          <h2>{title}</h2>
          <p>
            {t("stream.podcastLabel")}
            {item.durationMs !== null && <>, {formatDuration(item.durationMs)}</>}
          </p>
          <a className="pod-link" href={`/podcast/${item.id}?lang=${locale}`}>
            {t("stream.openPodcast")}
          </a>
        </div>
      </div>
      <AudioPlayer
        locale={locale}
        title={title}
        src={item.src}
        durationMs={item.durationMs}
        rate={rate}
        onRate={onRate}
      />
    </article>
  );
}

/** Letzte Seite des Feeds: ruhiges Ende, kein Neustart. */
export function FeedEnd({ locale, onTop }: { locale: Locale; onTop: () => void }) {
  const t = createT(locale);
  return (
    <div className="feed-end" data-step="" data-end="">
      <h2>{t("stream.endTitle")}</h2>
      <p>{t("stream.endBody")}</p>
      <div className="actions">
        <button type="button" className="btn" onClick={onTop}>
          <Icon name="arrowUp" size={20} />
          {t("stream.endTop")}
        </button>
        <a className="btn btn-quiet" href={`/?lang=${locale}`}>
          {t("stream.endHome")}
        </a>
      </div>
    </div>
  );
}
