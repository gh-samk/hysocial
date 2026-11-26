import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { typeKey } from "../lib/media.ts";
import { feedApiUrl, type TypeFlags } from "../lib/home.ts";
import { autoplayAllowed, isNear, pickActive, stepIndex } from "../lib/player.ts";
import type { EmbedPolicy } from "../lib/share.ts";
import { usePlayback } from "../lib/usePlayback.ts";
import {
  FILTER_PATH,
  toStream,
  type StreamFilter,
  type StreamItem,
  type StreamPage,
  type VideoItem,
} from "../lib/stream.ts";
import { FeedEnd } from "./FeedCards.tsx";
import FilterBar from "./FilterBar.tsx";
import PostCard from "./PostCard.tsx";
import type { PostCtx } from "./PostParts.tsx";
import PostSheets from "./PostSheets.tsx";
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
  /** Inhaltsarten der Instanz für die Filterleiste. */
  types: TypeFlags;
  /** Angemeldete Inhaberin: Bearbeiten-Knopf an jedem Beitrag. */
  owner: boolean;
  embedPolicy: EmbedPolicy;
  /** Profilkopf (statisch aus der Seite); scrollt mit dem Feed weg, die Filterleiste klebt oben. */
  children?: ReactNode;
};

const MODE = { all: "all", reel: "reels", video: "videos", image: "images" } as const;
const isVideo = (i: StreamItem): i is VideoItem => i.type === "reel" || i.type === "video";
const saveDataOn = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

export default function Feed(props: Props) {
  const { locale, origin } = props;
  const t = createT(locale);
  const filter = props.filter;
  const [list, setList] = useState(props.items);
  const [cursor, setCursor] = useState(props.nextCursor);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<"more" | "filter" | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [anchorId, setAnchorId] = useState<string | null>(props.startId);
  const [canAuto, setCanAuto] = useState(false);
  const [saveData, setSaveData] = useState(false);
  const [hint, setHint] = useState<{ id: string; text: string } | null>(null);
  const pb = usePlayback(locale);
  const { rate, say, sheet } = pb;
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
  const ctx: PostCtx = { locale, owner: props.owner, origin, embedPolicy: props.embedPolicy };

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
  // Oberkante je Schritt im Scrollbereich, abzüglich der klebenden Filterleiste, damit ein Beitrag direkt darunter beginnt.
  const tops = (f: HTMLElement) => {
    const bar = f.querySelector<HTMLElement>(".filterbar")?.offsetHeight ?? 0;
    return steps(f).map(
      (el) => el.getBoundingClientRect().top - f.getBoundingClientRect().top + f.scrollTop - bar,
    );
  };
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

  // Position für die Pfeile nach jeder Änderung der Liste (auch ohne Videos, die keine Beobachter-Meldung auslösen).
  useEffect(() => {
    const f = feed.current;
    if (f) setAt({ i: stepIndex(tops(f), f.scrollTop), n: steps(f).length });
  }, [list]);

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
    pb.announce(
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

  const toggleSound = (id: string | null) => {
    setHint(null);
    hinted.current = true;
    pb.toggleSound(id);
  };
  const info = (item: StreamItem | undefined) => item && pb.setSheet(item);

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
    else if (k === ">" || k === "<") pb.stepSpeed(k === ">" ? 1 : -1);
    else return;
    e.preventDefault();
  }

  const empty = list.length === 0 && !busy && !failed;
  return (
    <div className="feed-view" onKeyDown={onKeyDown}>
      <h1 className="visually-hidden">{t("stream.label")}</h1>
      <div
        className="feed"
        ref={feed}
        tabIndex={-1}
        data-mode={MODE[filter]}
        onScroll={onScroll}
        aria-busy={busy || undefined}
      >
        {props.children}
        <FilterBar locale={locale} types={props.types} value={filter} />
        {empty && (
          <div className="feedend">
            <h2>{t("stream.emptyTitle")}</h2>
            <p>{t("stream.emptyBody")}</p>
          </div>
        )}
        {list.map((item, i) => (
          <PostCard
            key={item.id}
            ctx={ctx}
            item={item}
            position={{ current: i + 1, total: list.length }}
            pb={pb}
            extras={
              isVideo(item)
                ? {
                    active: activeId === item.id,
                    near: activeId === item.id || isNear(videos.indexOf(item), anchor, saveData),
                    canAuto,
                    hint: hint?.id === item.id ? hint.text : null,
                    onSound: () => toggleSound(item.id),
                  }
                : undefined
            }
            name={props.siteName}
            avatarUrl={props.avatarUrl}
          />
        ))}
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
                className="btn btn-secondary"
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
      <div className="feednav">
        <button
          type="button"
          className="iconbtn"
          aria-label={t("stream.prev")}
          disabled={at.i <= 0}
          onClick={() => go(-1, true)}
        >
          <Icon name="chevronUp" size={24} />
        </button>
        <button
          type="button"
          className="iconbtn"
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
      <PostSheets
        locale={locale}
        sheet={sheet}
        rate={rate}
        onRate={pb.setRate}
        onClose={() => pb.setSheet(null)}
      />
    </div>
  );
}
