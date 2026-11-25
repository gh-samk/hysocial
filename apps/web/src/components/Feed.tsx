import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatDate } from "../lib/format.ts";
import { typeKey } from "../lib/media.ts";
import { feedApiUrl } from "../lib/mosaic.ts";
import {
  autoplayAllowed,
  formatRate,
  isNear,
  pickActive,
  stepIndex,
  stepRate,
} from "../lib/player.ts";
import { tagPath } from "../lib/public.ts";
import {
  FILTER_PATH,
  toBlocks,
  toStream,
  type StreamFilter,
  type StreamItem,
  type StreamPage,
  type VideoItem,
} from "../lib/stream.ts";
import { FeedEnd, ImageCard, NoteCard, PodcastCard } from "./FeedCards.tsx";
import FeedVideo from "./FeedVideo.tsx";
import FilterChips from "./FilterChips.tsx";
import { Sheet, SpeedSheet } from "./Sheet.tsx";
import { Icon, Notice } from "./ui.tsx";

type Props = {
  locale: Locale;
  filter: StreamFilter;
  items: StreamItem[];
  nextCursor: string | null;
  /** Beitrag, an dessen Stelle der Feed beginnt (Kachel-Link ?start=). */
  startId: string | null;
  /** Instanz-Schalter; zusätzlich gelten reduzierte Bewegung und Datensparmodus. */
  autoplay: boolean;
  origin: string;
  siteName: string;
  avatarUrl: string | null;
};

const MODE = { all: "all", reel: "reels", video: "videos", image: "images" } as const;
const isVideo = (i: StreamItem): i is VideoItem => i.type === "reel" || i.type === "video";
const saveDataOn = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

export default function Feed(props: Props) {
  const { locale, origin } = props;
  const t = createT(locale);
  const [filter, setFilter] = useState(props.filter);
  const [list, setList] = useState(props.items);
  const [cursor, setCursor] = useState(props.nextCursor);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"more" | "filter" | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [anchorId, setAnchorId] = useState<string | null>(props.startId);
  const [muted, setMuted] = useState(true);
  const [rate, setRate] = useState(1);
  const [audioRate, setAudioRate] = useState(1);
  const [canAuto, setCanAuto] = useState(false);
  const [saveData, setSaveData] = useState(false);
  const [sheet, setSheet] = useState<"speed" | VideoItem | null>(null);
  const [flash, setFlash] = useState<{ id: string; sound: "on" | "off" } | null>(null);
  const [hint, setHint] = useState<{ id: string; text: string } | null>(null);
  const [say, setSay] = useState("");
  const [at, setAt] = useState({ i: 0, n: 1 });
  const feed = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const ratios = useRef(new Map<string, number>());
  const latest = useRef(0);
  const hinted = useRef(false);

  const videos = list.filter(isVideo);
  const anchor = Math.max(
    0,
    videos.findIndex((v) => v.id === (anchorId ?? videos[0]?.id)),
  );
  const blocks = toBlocks(list);
  const shareUrl = (id: string, kind: StreamItem["type"]) =>
    `${origin}/${kind === "note" ? "n" : "p"}/${id}`;

  // Autoplay: Instanz-Schalter, reduzierte Bewegung und Datensparmodus (Spezifikation 7.14).
  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => {
      setSaveData(saveDataOn());
      setCanAuto(
        autoplayAllowed({
          instance: props.autoplay,
          reducedMotion: mq.matches,
          saveData: saveDataOn(),
        }),
      );
    };
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, [props.autoplay]);

  // Start an der Stelle der Kachel (sofort, ohne Animation). Der Fokus bleibt am Seitenanfang, damit der erste Tab den Skip-Link trifft.
  useLayoutEffect(() => {
    const f = feed.current;
    if (!f) return;
    const target =
      props.startId && f.querySelector<HTMLElement>(`[data-id="${CSS.escape(props.startId)}"]`);
    if (target) f.scrollTop = tops(f)[steps(f).indexOf(target)] ?? 0;
  }, []);

  const steps = (f: HTMLElement) => [...f.querySelectorAll<HTMLElement>("[data-step]")];
  // Oberkante je Schritt im Scrollbereich; Karten haben einen Rand oben (scroll-margin), damit sie nicht unter den Chips landen.
  const tops = (f: HTMLElement) =>
    steps(f).map(
      (el) =>
        el.getBoundingClientRect().top -
        f.getBoundingClientRect().top +
        f.scrollTop -
        (parseFloat(getComputedStyle(el).scrollMarginTop) || 0),
    );
  const go = (dir: -1 | 1, smooth: boolean) => {
    const f = feed.current;
    if (!f) return;
    const all = tops(f);
    const to = all[Math.min(all.length - 1, Math.max(0, stepIndex(all, f.scrollTop) + dir))];
    f.scrollTo({
      top: to ?? 0,
      behavior:
        smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto",
    });
  };
  const sync = () => {
    const f = feed.current;
    if (f) setAt({ i: stepIndex(tops(f), f.scrollTop), n: steps(f).length });
  };
  // Beim Scrollen höchstens einmal je Bild nachmessen.
  const frame = useRef(0);
  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(sync);
  };

  // Aktiv wird das Element mit dem größten Sichtanteil ab 50 % (nur Reels und Videokarten).
  useEffect(() => {
    const f = feed.current;
    if (!f) return;
    const els = [...f.querySelectorAll<HTMLElement>("[data-pl]")];
    ratios.current.clear();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          ratios.current.set((e.target as HTMLElement).dataset.id!, e.intersectionRatio);
        const order = [...f.querySelectorAll<HTMLElement>("[data-pl]")].map((el) => el.dataset.id!);
        setActiveId(pickActive(ratios.current, order));
        sync();
      },
      { root: f, threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [list]);

  // Das aktive Element bestimmt Adresse, Nachbar-Vorladen, Ansage und den einmaligen Hinweis.
  useEffect(() => {
    if (!activeId) return;
    setAnchorId(activeId);
    history.replaceState(null, "", `/p/${activeId}?lang=${locale}`); // Deep-Link ohne neuen Verlaufseintrag
    const item = videos.find((v) => v.id === activeId);
    if (!item) return;
    setSay(
      t("stream.announce", {
        title: item.title || t("media.untitled"),
        type: t(typeKey(item.type)),
        current: list.indexOf(item) + 1,
        total: list.length,
      }),
    );
    if (hinted.current || item.type !== "reel") return;
    const text = canAuto
      ? t("stream.soundHint")
      : saveData || !props.autoplay
        ? t("stream.noAutoplay")
        : null;
    if (!text) return;
    hinted.current = true;
    setHint({ id: activeId, text });
  }, [activeId]);
  useEffect(() => {
    if (!hint) return;
    const id = window.setTimeout(() => setHint(null), 3500);
    return () => clearTimeout(id);
  }, [hint]);
  useEffect(() => {
    if (!flash) return;
    const id = window.setTimeout(() => setFlash(null), 650);
    return () => clearTimeout(id);
  }, [flash]);
  // Tab im Hintergrund pausiert, Rückkehr setzt nur bei erlaubtem Autoplay fort.
  useEffect(() => {
    const onVis = () => {
      const el = feed.current?.querySelector<HTMLVideoElement>("[data-pl].is-active video");
      if (document.hidden) el?.pause();
      else if (canAuto && !document.querySelector("dialog[open]")) el?.play().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [canAuto]);

  async function load(f: StreamFilter, cur: string | null, replace: boolean) {
    const id = ++latest.current;
    setBusy(true);
    setFailed(null);
    if (replace) {
      setList([]);
      setActiveId(null);
    }
    const r = await post<StreamPage>(feedApiUrl(f, cur), undefined, undefined, "GET");
    if (id !== latest.current) return;
    setBusy(false);
    if (r.status !== 200) return setFailed(replace ? "filter" : "more");
    const add = r.data.items.map(toStream).filter((i): i is StreamItem => i !== null);
    setList((l) => (replace ? add : [...l, ...add]));
    setCursor(r.data.nextCursor);
    if (replace) {
      setAnchorId(add.find(isVideo)?.id ?? null);
      feed.current?.scrollTo({ top: 0 });
    }
  }
  // Nachladen zwei Folien vor dem Ende; nach jeder Seite neu gesetzt, damit ein noch sichtbares Ende weiterlädt.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor || busy || failed) return;
    const io = new IntersectionObserver(
      (e) => e[0]?.isIntersecting && void load(filter, cursor, false),
      {
        root: feed.current,
        rootMargin: "0px 0px 200% 0px",
      },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [cursor, busy, failed, filter]);

  const choose = (f: StreamFilter) => {
    if (f === filter) return;
    setFilter(f);
    history.replaceState(null, "", `${FILTER_PATH[f]}?lang=${locale}`);
    void load(f, null, true);
  };

  const toggleSound = (id: string | null) => {
    const next = !muted;
    setMuted(next);
    setHint(null);
    hinted.current = true;
    if (id) setFlash({ id, sound: next ? "off" : "on" });
    setSay(t(next ? "stream.soundOff" : "stream.soundOn"));
  };
  const chooseRate = (r: number) => {
    setRate(r);
  };
  const info = (item: VideoItem | undefined) => item && setSheet(item);

  // Kürzel wirken nur, solange der Fokus im Feed liegt (WCAG 2.1.4); Eingabefelder und Regler behalten ihre Tasten.
  function onKeyDown(e: React.KeyboardEvent) {
    const el = e.target as HTMLElement;
    if (document.querySelector("dialog[open]") || e.ctrlKey || e.metaKey || e.altKey) return;
    if (el.closest("input,textarea,select,[role=slider]")) return;
    const video = feed.current?.querySelector<HTMLVideoElement>("[data-pl].is-active video");
    const active = videos.find((v) => v.id === activeId);
    const k = e.key;
    if (k === "ArrowDown" || k === "PageDown" || k === "j") go(1, false);
    else if (k === "ArrowUp" || k === "PageUp" || k === "k") go(-1, false);
    else if (k === "Home") feed.current?.scrollTo({ top: 0 });
    else if (k === "End") feed.current?.scrollTo({ top: feed.current.scrollHeight });
    else if (k === " " && !el.closest("button,a")) {
      if (!video) return;
      if (video.paused) {
        if (video.ended) video.currentTime = 0;
        video.play().catch(() => {});
      } else video.pause();
    } else if ((k === "m" || k === "M") && active) toggleSound(active.id);
    else if ((k === "i" || k === "I") && active) info(active);
    else if (k === ">" || k === "<") {
      const next = stepRate(rate, k === ">" ? 1 : -1);
      chooseRate(next);
      setSay(
        t("player.speedChanged", {
          rate: t("player.speedValue", { rate: formatRate(next, locale) }),
        }),
      );
    } else return;
    e.preventDefault();
  }

  const chips = [
    { key: "all", icon: "grid", label: t("stream.chipAll") },
    { key: "reel", icon: "reel", label: t("stream.chipReels") },
    { key: "video", icon: "video", label: t("stream.chipVideos") },
  ] as const;
  const empty = list.length === 0 && !busy && !failed;
  const video = (item: VideoItem) => (
    <FeedVideo
      key={item.id}
      locale={locale}
      item={item}
      position={{ current: list.indexOf(item) + 1, total: list.length }}
      active={activeId === item.id}
      near={activeId === item.id || isNear(videos.indexOf(item), anchor, saveData)}
      muted={muted}
      rate={rate}
      canAuto={canAuto}
      soundFlash={flash?.id === item.id ? flash.sound : null}
      hint={hint?.id === item.id ? hint.text : null}
      shareUrl={shareUrl(item.id, item.type)}
      onSound={() => toggleSound(item.id)}
      onSpeed={() => setSheet("speed")}
      onInfo={() => info(item)}
    />
  );
  const card = (item: StreamItem) => {
    const key = item.id;
    if (item.type === "video") return video(item);
    if (item.type === "image") {
      return <ImageCard key={key} locale={locale} item={item} shareUrl={shareUrl(key, "image")} />;
    }
    if (item.type === "podcast") {
      return (
        <PodcastCard key={key} locale={locale} item={item} rate={audioRate} onRate={setAudioRate} />
      );
    }
    if (item.type === "note") {
      return (
        <NoteCard
          key={key}
          locale={locale}
          item={item}
          name={props.siteName}
          avatarUrl={props.avatarUrl}
          shareUrl={shareUrl(key, "note")}
        />
      );
    }
    return null;
  };

  return (
    <div className="feed-view on-media" onKeyDown={onKeyDown}>
      <h1 className="visually-hidden">{t("stream.label")}</h1>
      {filter !== "image" && (
        <div className="feed-chips">
          <FilterChips
            items={chips}
            value={filter as "all" | "reel" | "video"}
            onChange={choose}
            label={t("stream.filterLabel")}
            onMedia
          />
        </div>
      )}
      <div
        className="feed"
        ref={feed}
        tabIndex={-1}
        data-mode={MODE[filter]}
        onScroll={onScroll}
        aria-busy={busy || undefined}
      >
        {empty && (
          <div className="feed-end">
            <h2>{t("stream.emptyTitle")}</h2>
            <p>{t("stream.emptyBody")}</p>
          </div>
        )}
        {blocks.map((b, bi) => {
          if (b.kind === "slide") return video(b.item);
          return (
            <section className="stack" key={`s${bi}`}>
              {b.items.map(card)}
            </section>
          );
        })}
        {failed && (
          <div className="feed-note">
            <Notice kind="danger">
              <p>{t("stream.error")}</p>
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
          </div>
        )}
        {cursor && !failed && <div ref={sentinel} aria-hidden="true" />}
        {busy && list.length > 0 && (
          <p className="feed-note feed-late">{t("stream.loadingMore")}</p>
        )}
        {cursor && (
          <noscript>
            <p className="feed-note">
              <a
                className="btn"
                href={`${FILTER_PATH[filter]}?cursor=${encodeURIComponent(cursor)}&lang=${locale}`}
              >
                {t("mosaic.loadMore")}
              </a>
            </p>
          </noscript>
        )}
        {!cursor && !busy && !empty && !failed && (
          <FeedEnd
            locale={locale}
            onTop={() =>
              feed.current?.scrollTo({
                top: 0,
                behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? "auto"
                  : "smooth",
              })
            }
          />
        )}
      </div>
      <div className="feed-arrows">
        <button
          type="button"
          className="fbtn"
          aria-label={t("stream.prev")}
          disabled={at.i <= 0}
          onClick={() => go(-1, true)}
        >
          <Icon name="chevronUp" size={24} />
        </button>
        <button
          type="button"
          className="fbtn"
          aria-label={t("stream.next")}
          disabled={at.i >= at.n - 1}
          onClick={() => go(1, true)}
        >
          <Icon name="chevronDown" size={24} />
        </button>
      </div>
      <p className="visually-hidden" role="status">
        {say}
      </p>
      {sheet === "speed" && (
        <SpeedSheet
          locale={locale}
          value={rate}
          onChange={chooseRate}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet && sheet !== "speed" && (
        <Sheet locale={locale} title={t("stream.infoTitle")} onClose={() => setSheet(null)}>
          <h3 className="info-title">{sheet.title || t("media.untitled")}</h3>
          <p className="muted">
            <time dateTime={sheet.date}>{formatDate(sheet.date, locale)}</time>
          </p>
          {sheet.description && <p>{sheet.description}</p>}
          {sheet.tags.length > 0 && (
            <p className="info-tags">
              {sheet.tags.map((tag) => (
                <a key={tag} href={`${tagPath(tag)}?lang=${locale}`}>
                  #{tag}
                </a>
              ))}
            </p>
          )}
          <p className="muted">{t("stream.noCaptions")}</p>
        </Sheet>
      )}
    </div>
  );
}
