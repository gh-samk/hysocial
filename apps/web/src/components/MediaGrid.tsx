import { useEffect, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatDuration } from "../lib/format.ts";
import { ratioVar, type MediaType } from "../lib/media.ts";
import {
  REELS_EVENT,
  listUrl,
  toGridItem,
  toReel,
  type GridItem,
  type PublicPage,
} from "../lib/public.ts";
import type { T } from "./ui.tsx";
import { Notice, Spinner } from "./ui.tsx";

type Props = {
  locale: Locale;
  type: MediaType;
  items: GridItem[];
  nextCursor: string | null;
  /** Typname für grid.listLabel. */
  section: string;
  /** Startseite: eine Zeile, kein Nachladen. */
  row?: boolean;
};

function Card({ item, t }: { item: GridItem; t: T }) {
  const [broken, setBroken] = useState(false);
  const duration =
    item.type !== "image" && item.durationMs !== null ? formatDuration(item.durationMs) : null;
  return (
    <li>
      <a id={`card-${item.publicId}`} className="media-card" href={`/p/${item.publicId}`}>
        <figure>
          <div className="media-frame" style={{ aspectRatio: ratioVar(item.type) }}>
            {item.thumbUrl && !broken ? (
              <img
                src={item.thumbUrl}
                alt=""
                loading="lazy"
                decoding="async"
                width={item.width ?? undefined}
                height={item.height ?? undefined}
                onError={() => setBroken(true)}
              />
            ) : (
              <span className="muted">{t("media.noThumb")}</span>
            )}
          </div>
          <figcaption>
            <span className={item.title ? "media-title" : "media-title muted"}>
              {item.title || t("media.untitled")}
            </span>
            {duration && (
              <span className="media-meta" aria-label={t("grid.durationAria", { duration })}>
                {duration}
              </span>
            )}
          </figcaption>
        </figure>
      </a>
    </li>
  );
}

export default function MediaGrid({ locale, type, items, nextCursor, section, row }: Props) {
  const t = createT(locale);
  const [list, setList] = useState(items);
  const [cursor, setCursor] = useState(nextCursor);
  const [hydrated, setHydrated] = useState(false); // vor JS: echter Link, danach Button
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null);

  useEffect(() => setHydrated(true), []);
  useEffect(() => {
    if (focusId) document.getElementById(`card-${focusId}`)?.focus();
  }, [focusId]);

  async function more() {
    if (loading || !cursor) return;
    setLoading(true);
    setFailed(false);
    const r = await post<PublicPage>(listUrl(type, cursor), undefined, undefined, "GET");
    setLoading(false);
    if (r.status !== 200) return setFailed(true);
    const add = r.data.items.map(toGridItem);
    setList((l) => [...l, ...add]);
    setCursor(r.data.nextCursor);
    setAnnounce(t("grid.loadedAnnounce", { count: add.length }));
    setFocusId(add[0]?.publicId ?? null);
    if (type === "reel")
      window.dispatchEvent(new CustomEvent(REELS_EVENT, { detail: add.map(toReel) }));
  }

  return (
    <>
      <ul
        className={row ? "media-grid media-grid-row" : "media-grid"}
        aria-label={t("grid.listLabel", { section })}
      >
        {list.map((i) => (
          <Card key={i.publicId} item={i} t={t} />
        ))}
      </ul>
      <p className="visually-hidden" aria-live="polite">
        {announce}
      </p>
      {failed && (
        <Notice kind="danger">
          <p>{t("grid.loadMoreError")}</p>
        </Notice>
      )}
      {!row &&
        list.length > 0 &&
        (cursor ? (
          <p className="grid-more">
            {hydrated ? (
              <button
                type="button"
                className="btn btn-secondary"
                aria-busy={loading || undefined}
                disabled={loading}
                onClick={more}
              >
                {loading && <Spinner />}
                {loading ? t("grid.loadingMore") : failed ? t("app.retry") : t("grid.loadMore")}
              </button>
            ) : (
              <a
                className="btn btn-secondary"
                href={`?cursor=${encodeURIComponent(cursor)}&lang=${locale}`}
              >
                {t("grid.loadMore")}
              </a>
            )}
          </p>
        ) : (
          <p className="grid-more muted">{t("grid.end")}</p>
        ))}
    </>
  );
}
