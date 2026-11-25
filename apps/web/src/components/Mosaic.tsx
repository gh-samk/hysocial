import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatDuration } from "../lib/format.ts";
import { typeKey } from "../lib/media.ts";
import {
  feedApiUrl,
  filterChips,
  tileHref,
  tileRatio,
  toTile,
  type FeedPage,
  type MosaicFilter,
  type MosaicTile,
} from "../lib/mosaic.ts";
import FilterChips from "./FilterChips.tsx";
import { Icon, Notice, type T } from "./ui.tsx";

function Tile({ tile, t, locale }: { tile: MosaicTile; t: T; locale: Locale }) {
  const [broken, setBroken] = useState(false);
  const duration = tile.durationMs === null ? null : formatDuration(tile.durationMs);
  const showThumb = !!tile.thumbUrl && !broken;
  const title = tile.title || t("media.untitled");
  const label =
    tile.type === "note"
      ? t("mosaic.tileNoteLabel", { text: tile.text ?? "" })
      : tile.type === "podcast"
        ? t("mosaic.tilePodcastLabel", { title, duration: duration ?? "" })
        : [
            t("mosaic.tileLabel", { title, type: t(typeKey(tile.type)) }),
            // Die sichtbare Dauer gehört in den Namen (WCAG 2.5.3).
            duration && t("grid.durationAria", { duration }),
          ]
            .filter(Boolean)
            .join(", ");
  return (
    <li style={{ "--r": tileRatio(tile).toFixed(4) } as CSSProperties}>
      <a className={`tile t-${tile.type}`} href={tileHref(tile, locale)} aria-label={label}>
        {tile.type === "note" && <span>{tile.text}</span>}
        {tile.type !== "note" && showThumb && (
          <img
            src={tile.thumbUrl!}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setBroken(true)}
          />
        )}
        {tile.type !== "note" && !showThumb && (
          // Symbol statt Text: sichtbarer Text müsste vor der Dauer im Namen stehen (WCAG 2.5.3)
          <span className="tile-none" aria-hidden="true">
            <Icon name={tile.type} size={32} />
          </span>
        )}
        {duration && tile.type !== "image" && (
          <span className="dur" aria-hidden="true">
            <Icon name={tile.type === "podcast" ? "headphones" : "play"} size={16} />
            {duration}
          </span>
        )}
      </a>
    </li>
  );
}

export default function Mosaic({
  locale,
  items,
  nextCursor,
  notesEnabled,
}: {
  locale: Locale;
  items: MosaicTile[];
  nextCursor: string | null;
  notesEnabled: boolean;
}) {
  const t = createT(locale);
  const [filter, setFilter] = useState<MosaicFilter>("all");
  const [list, setList] = useState(items);
  const [cursor, setCursor] = useState(nextCursor);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"more" | "filter" | null>(null);
  const [announce, setAnnounce] = useState("");
  const latest = useRef(0);
  const sentinel = useRef<HTMLDivElement>(null);

  /** replace: erste Seite eines neuen Filters; sonst Nachladen. Eine veraltete Antwort wird verworfen. */
  async function load(f: MosaicFilter, cur: string | null, replace: boolean) {
    const id = ++latest.current;
    setBusy(true);
    setFailed(null);
    if (replace) setList([]);
    const r = await post<FeedPage>(feedApiUrl(f, cur), undefined, undefined, "GET");
    if (id !== latest.current) return;
    setBusy(false);
    if (r.status !== 200) return setFailed(replace ? "filter" : "more");
    const add = r.data.items.map(toTile);
    setList((l) => (replace ? add : [...l, ...add]));
    setCursor(r.data.nextCursor);
    if (!replace) setAnnounce(t("mosaic.loadedAnnounce", { count: add.length }));
  }

  // Sentinel anderthalb Bildschirme vor dem Ende; nach jeder Seite neu gesetzt, damit ein noch sichtbares Ende weiterlädt.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || busy || failed) return;
    const io = new IntersectionObserver(
      (e) => e[0]?.isIntersecting && void load(filter, cursor, false),
      { rootMargin: "0px 0px 150% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [cursor, busy, failed, filter]);

  const choose = (f: MosaicFilter) => {
    if (f === filter) return;
    setFilter(f);
    void load(f, null, true);
  };
  const chips = filterChips(notesEnabled).map((c) => ({ ...c, label: t(c.label) }));

  return (
    <>
      <div className="sticky-chips">
        <FilterChips
          items={chips}
          value={filter}
          onChange={choose}
          label={t("mosaic.filterLabel")}
        />
      </div>
      <div className="mosaic-box" aria-busy={busy || undefined}>
        {list.length > 0 && (
          <ul className="mosaic" aria-label={t("mosaic.listLabel")}>
            {list.map((i) => (
              <Tile key={i.id} tile={i} t={t} locale={locale} />
            ))}
          </ul>
        )}
        {list.length === 0 && !busy && !failed && (
          <div className="state">
            <h2>{t(filter === "all" ? "mosaic.emptyTitle" : "mosaic.emptyFilterTitle")}</h2>
            <p>{t(filter === "all" ? "mosaic.emptyBody" : "mosaic.emptyFilterBody")}</p>
            {filter !== "all" && (
              <button type="button" className="btn btn-secondary" onClick={() => choose("all")}>
                {t("mosaic.emptyFilterReset")}
              </button>
            )}
          </div>
        )}
        {failed && (
          <Notice kind="danger">
            <p>{t(failed === "filter" ? "mosaic.error" : "mosaic.loadMoreError")}</p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                void load(filter, failed === "filter" ? null : cursor, failed === "filter")
              }
            >
              {t("app.retry")}
            </button>
          </Notice>
        )}
        {cursor && !failed && <div ref={sentinel} aria-hidden="true" />}
        {busy && list.length > 0 && <p className="end-note">{t("mosaic.loadingMore")}</p>}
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
        {!cursor && !busy && list.length > 0 && <p className="end-note">{t("mosaic.end")}</p>}
      </div>
      <p className="visually-hidden" role="status">
        {announce}
      </p>
    </>
  );
}
