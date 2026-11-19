import { useEffect, useState, type ReactNode } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatDuration } from "../lib/format.ts";
import { ratioVar, typeKey, type MediaType } from "../lib/media.ts";
import {
  REELS_EVENT,
  listUrl,
  toGridItem,
  toReel,
  withCursor,
  type GridItem,
  type PublicPage,
} from "../lib/public.ts";
import type { T } from "./ui.tsx";
import { Notice, Spinner } from "./ui.tsx";

type Props = {
  locale: Locale;
  /** Typ-Bereich; ohne Typ ein gemischtes Raster (Sammlung, Tag, Suche): Felder 4:3, Typname in der Metazeile. */
  type?: MediaType;
  items: GridItem[];
  nextCursor: string | null;
  /** Typname für grid.listLabel. */
  section: string;
  /** Startseite: eine Zeile, kein Nachladen. */
  row?: boolean;
  /** Eigener Listenname (ersetzt grid.listLabel). */
  label?: string;
  /** Sammlung: geordnete Liste mit Reihenfolgenummer; start = Zahl der Beiträge vor dieser Seite. */
  numbered?: { start: number };
  /** Nachladen aus einer anderen Quelle: API-Adresse und Seitenadresse, an die ?cursor= bzw. &cursor= kommt. */
  more?: { api: string; page: string };
};

function Card({ item, t, mixed, n }: { item: GridItem; t: T; mixed: boolean; n?: number }) {
  const [broken, setBroken] = useState(false);
  const duration =
    item.type !== "image" && item.durationMs !== null ? formatDuration(item.durationMs) : null;
  return (
    <li>
      <a id={`card-${item.publicId}`} className="media-card" href={`/p/${item.publicId}`}>
        <figure>
          <div
            className="media-frame"
            style={{ aspectRatio: ratioVar(mixed ? "image" : item.type) }}
          >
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
            {n !== undefined && (
              <span className="media-meta" aria-hidden="true">
                {n}
              </span>
            )}
            <span className={item.title ? "media-title" : "media-title muted"}>
              {item.title || t("media.untitled")}
            </span>
            {mixed && (
              <span className="media-meta">
                {t(typeKey(item.type))}
                {duration && ` · ${duration}`}
              </span>
            )}
            {!mixed && duration && (
              <span className="media-meta">
                <span aria-hidden="true">{duration}</span>
                <span className="visually-hidden">{t("grid.durationAria", { duration })}</span>
              </span>
            )}
          </figcaption>
        </figure>
      </a>
    </li>
  );
}

function List({
  ordered,
  children,
  ...rest
}: {
  ordered: boolean;
  children: ReactNode;
  className: string;
  "aria-label": string;
}) {
  return ordered ? <ol {...rest}>{children}</ol> : <ul {...rest}>{children}</ul>;
}

export default function MediaGrid({
  locale,
  type,
  items,
  nextCursor,
  section,
  row,
  label,
  numbered,
  more: source,
}: Props) {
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
    const url = source ? withCursor(source.api, cursor) : listUrl(type!, cursor);
    const r = await post<PublicPage>(url, undefined, undefined, "GET");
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
      <List
        className={row ? "media-grid media-grid-row" : "media-grid"}
        aria-label={label ?? t("grid.listLabel", { section })}
        ordered={!!numbered}
      >
        {list.map((i, index) => (
          <Card
            key={i.publicId}
            item={i}
            t={t}
            mixed={!type}
            n={numbered ? numbered.start + index + 1 : undefined}
          />
        ))}
      </List>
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
                href={`${source ? `${withCursor(source.page, cursor)}${numbered ? `&n=${numbered.start + list.length}` : ""}` : `?cursor=${encodeURIComponent(cursor)}`}&lang=${locale}`}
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
