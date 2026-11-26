import type { CSSProperties } from "react";
import { createT } from "@hysocial/i18n";
import { formatDuration, formatNoteTime } from "../lib/format.ts";
import { noteHref } from "../lib/notes.ts";
import { imageRatio, type ImageItem, type NoteItem, type PodcastItem } from "../lib/stream.ts";
import AudioPlayer from "./AudioPlayer.tsx";
import AvatarImg from "./AvatarImg.tsx";
import { ActionRow, Tags, type PostCtx } from "./PostParts.tsx";
import { Icon } from "./ui.tsx";

/**
 * Bild: Box im eigenen Seitenverhältnis (3:2, 4:3, 5:4, 16:9, 9:16, 1:1), nichts wird beschnitten. Desktop höchstens 306 px hoch
 * (Hochformat 480), mobil passt der ganze Beitrag in einen Bildschirm (--img-fit); beides regelt das Stylesheet über --ar und data-p.
 * `link`: das Bild führt zur Einzelseite (im Feed), dort selbst nicht.
 */
export function ImageCard({
  ctx,
  item,
  onInfo,
  link = true,
}: {
  ctx: PostCtx;
  item: ImageItem;
  onInfo: () => void;
  link?: boolean;
}) {
  const { locale } = ctx;
  const t = createT(locale);
  const title = item.title || t("media.untitled");
  const ar = imageRatio(item.width, item.height);
  const img = (
    <img
      className="imgf"
      data-p={ar < 1 ? "" : undefined}
      style={{ "--ar": ar.toFixed(4) } as CSSProperties}
      src={item.src}
      alt={title}
      width={item.width ?? undefined}
      height={item.height ?? undefined}
      loading="lazy"
      decoding="async"
    />
  );
  return (
    <article className="post" data-type="image" data-id={item.id} data-step="" aria-label={title}>
      <div className="imgwrap">
        {link ? (
          <a className="imgf-a" href={`/p/${item.id}?lang=${locale}`}>
            {img}
          </a>
        ) : (
          img
        )}
      </div>
      <div className="post-body">
        {item.title && <h2 className="post-title">{item.title}</h2>}
        {item.description && <p className="post-desc">{item.description}</p>}
        <Tags locale={locale} tags={item.tags} />
      </div>
      <ActionRow
        ctx={ctx}
        id={item.id}
        date={item.date}
        title={title}
        type="image"
        ratio={ar}
        onInfo={onInfo}
      />
    </article>
  );
}

/** Tweet: Avatar (eine Quelle), Name, Text, Aktionszeile mit Datum und Uhrzeit; das Datum führt zur Einzelseite /n/<id>. */
export function NoteCard({
  ctx,
  item,
  name,
  avatarUrl,
}: {
  ctx: PostCtx;
  item: NoteItem;
  name: string;
  avatarUrl: string | null;
}) {
  const { locale } = ctx;
  const t = createT(locale);
  const date = formatNoteTime(item.date, locale);
  return (
    <article
      className="post"
      data-type="note"
      data-id={item.id}
      data-step=""
      aria-label={t("notes.rowLabel", { date })}
    >
      <div className="byline">
        <AvatarImg url={avatarUrl} name={name} />
        <b>{name}</b>
      </div>
      <a className="post-text" href={noteHref(item.id, locale)}>
        {item.text}
      </a>
      <ActionRow ctx={ctx} id={item.id} date={item.date} title={item.text} type="note" />
    </article>
  );
}

/** Podcast-Karte: Cover 1:1 mit Text daneben (P6), Beschreibung, voller Player und Aktionszeile auf der Textkante. Audio startet nur per Tippen. */
export function PodcastCard({
  ctx,
  item,
  rate,
  onRate,
  onInfo,
}: {
  ctx: PostCtx;
  item: PodcastItem;
  rate: number;
  onRate: (rate: number) => void;
  onInfo: () => void;
}) {
  const { locale } = ctx;
  const t = createT(locale);
  const title = item.title || t("media.untitled");
  return (
    <article className="post" data-type="podcast" data-id={item.id} data-step="" aria-label={title}>
      <div className="podcard">
        {item.coverUrl ? (
          <img src={item.coverUrl} alt="" loading="lazy" decoding="async" width="96" height="96" />
        ) : (
          <span className="cov-none" aria-hidden="true">
            <Icon name="headphones" size={32} />
          </span>
        )}
        <div>
          <p className="kind">
            <Icon name="podcast" size={16} />
            {t("stream.podcastLabel")}
            {item.durationMs !== null && <> · {formatDuration(item.durationMs)}</>}
          </p>
          <h2 className="post-title">{title}</h2>
          {item.description && <p className="post-desc">{item.description}</p>}
          <a className="linkrow" href={`/podcast/${item.id}?lang=${locale}`}>
            {t("stream.openPodcast")}
            <Icon name="arrowRight" size={20} />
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
      <ActionRow
        ctx={ctx}
        id={item.id}
        date={item.date}
        title={title}
        type="podcast"
        onInfo={onInfo}
      />
    </article>
  );
}

/** Letzte Seite des Feeds: ruhiges Ende, kein Neustart. */
export function FeedEnd({ locale, onTop }: { locale: PostCtx["locale"]; onTop: () => void }) {
  const t = createT(locale);
  return (
    <div className="feedend" data-step="" data-end="">
      <h2>{t("stream.endTitle")}</h2>
      <p>{t("stream.endBody")}</p>
      <div className="row">
        <button type="button" className="btn btn-secondary" onClick={onTop}>
          <Icon name="arrowUp" size={24} />
          {t("stream.endTop")}
        </button>
        <a className="btn btn-secondary" href={`/?lang=${locale}`}>
          {t("stream.endHome")}
        </a>
      </div>
    </div>
  );
}
