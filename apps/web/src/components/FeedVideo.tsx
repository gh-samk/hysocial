import { useEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { formatDate, formatDuration } from "../lib/format.ts";
import { typeKey } from "../lib/media.ts";
import { formatClock, formatRate, seekKey } from "../lib/player.ts";
import { tagPath } from "../lib/public.ts";
import type { VideoItem } from "../lib/stream.ts";
import ShareButton from "./ShareButton.tsx";
import { Icon } from "./ui.tsx";

type VState = "idle" | "playing" | "paused" | "ended" | "error";

export type VideoProps = {
  locale: Locale;
  item: VideoItem;
  position: { current: number; total: number };
  /** Das eine Element, das gerade spielen darf. */
  active: boolean;
  /** Quelle laden (aktiv und Nachbarn); sonst nur Poster. */
  near: boolean;
  muted: boolean;
  rate: number;
  canAuto: boolean;
  /** Rückmeldung nach dem Umschalten des Tons: welches Symbol 650 ms in der Mitte steht. */
  soundFlash: "on" | "off" | null;
  /** Hinweistext unter den Chips (nur Reel, kurz nach dem Start), sonst null. */
  hint: string | null;
  shareUrl: string;
  onSound: () => void;
  onSpeed: () => void;
  onInfo: () => void;
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Reel (9:16-Folie mit Rail) oder Videokarte (16:9 mit Steuerzeile darunter). Beide teilen eine Zustandsmaschine:
 * idle, playing, paused, ended, error. Kein loop, kein Wechsel nach dem Ende. Gespielt wird nur, wenn `active` gilt.
 */
export default function FeedVideo(p: VideoProps) {
  const { item, active, near, muted, rate, canAuto } = p;
  const t = createT(p.locale);
  const reel = item.type === "reel";
  const v = useRef<HTMLVideoElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const hadSrc = useRef(near);
  const [state, setState] = useState<VState>("idle");
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(item.durationMs === null ? 0 : item.durationMs / 1000);

  const show = (f: number) => {
    if (fill.current) fill.current.style.transform = `scaleX(${clamp01(f)})`;
  };
  const play = () => {
    const el = v.current;
    if (!el) return;
    if (el.ended || state === "ended") el.currentTime = 0;
    el.muted = muted;
    el.playbackRate = rate;
    el.play().catch(() => setState("idle")); // der Browser lehnt ab: Abspielsymbol, Tippen startet
  };

  useEffect(() => {
    if (v.current) v.current.muted = muted;
  }, [muted]);
  useEffect(() => {
    if (v.current) v.current.defaultPlaybackRate = v.current.playbackRate = rate;
  }, [rate]);
  useEffect(() => {
    if (!v.current) return;
    if (active && canAuto) play();
    if (!active) v.current.pause();
  }, [active, canAuto]);
  // Quelle freigeben, sobald das Element weit weg ist (Speicher, Datenverbrauch).
  useEffect(() => {
    if (!near && hadSrc.current && v.current) {
      v.current.pause();
      v.current.load();
      setState("idle");
      show(0);
    }
    hadSrc.current = near;
  }, [near]);
  // Fortschritt pro Bild, solange gespielt wird (kein Ruckeln wie bei timeupdate).
  useEffect(() => {
    if (state !== "playing") return;
    let id = 0;
    const tick = () => {
      const el = v.current;
      if (el?.duration) show(el.currentTime / el.duration);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [state]);

  const seek = (f: number) => {
    const el = v.current;
    if (!el?.duration) return;
    el.currentTime = clamp01(f) * el.duration;
    show(f);
    setTime(el.currentTime);
    if (el.currentTime < el.duration) setState((s) => (s === "ended" ? "paused" : s));
  };
  const frac = length ? clamp01(time / length) : 0;
  const bar = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.classList.add("drag");
      seek(
        (e.clientX - e.currentTarget.getBoundingClientRect().left) / e.currentTarget.offsetWidth,
      );
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) =>
      e.currentTarget.classList.contains("drag") &&
      seek(
        (e.clientX - e.currentTarget.getBoundingClientRect().left) / e.currentTarget.offsetWidth,
      ),
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) =>
      e.currentTarget.classList.remove("drag"),
    onPointerCancel: (e: React.PointerEvent<HTMLDivElement>) =>
      e.currentTarget.classList.remove("drag"),
    onKeyDown: (e: React.KeyboardEvent) => {
      const to = seekKey(e.key, frac);
      if (to === null) return;
      e.preventDefault();
      seek(to);
    },
  };

  const title = item.title || t("media.untitled");
  const playing = state === "playing";
  const flashIcon = p.soundFlash
    ? p.soundFlash === "on"
      ? "vol"
      : "volOff"
    : state === "ended"
      ? "replay"
      : state === "error"
        ? "close"
        : "play";
  const tapLabel =
    state === "ended"
      ? t("stream.replay")
      : state === "idle" || state === "paused"
        ? t("stream.tapToPlay")
        : t(muted ? "reel.unmute" : "reel.mute");
  const speed = t("player.speedValue", { rate: formatRate(rate, p.locale) });
  const tap = () => (state === "playing" ? p.onSound() : play());

  const media = (
    <>
      <video
        ref={v}
        src={near ? item.src : undefined}
        poster={item.poster ?? undefined}
        preload={active ? "auto" : "metadata"}
        playsInline
        tabIndex={-1}
        aria-hidden="true"
        onPlay={(e) => {
          if (!e.currentTarget.muted) document.querySelectorAll("audio").forEach((a) => a.pause());
          setState("playing");
        }}
        onPause={(e) => !e.currentTarget.ended && setState((s) => (s === "playing" ? "paused" : s))}
        onEnded={() => {
          setState("ended");
          show(1);
          setTime(v.current?.duration ?? 0);
        }}
        onError={(e) => e.currentTarget.getAttribute("src") && setState("error")}
        onLoadedMetadata={(e) => {
          setLength(e.currentTarget.duration);
          e.currentTarget.playbackRate = rate;
        }}
        onTimeUpdate={(e) => {
          setTime(e.currentTarget.currentTime);
          if (state !== "playing" && e.currentTarget.duration)
            show(e.currentTarget.currentTime / e.currentTarget.duration);
        }}
      />
      <button type="button" className="tap" aria-label={tapLabel} onClick={tap} />
    </>
  );
  const overlay = (
    <>
      <div className={p.soundFlash ? "flash show" : "flash"} aria-hidden="true">
        <span>
          <Icon name={flashIcon} filled={flashIcon === "play"} size={36} />
        </span>
      </div>
      <div className="slide-err">
        <p>{t("stream.videoError")}</p>
        <button
          type="button"
          className="btn"
          onClick={() => {
            v.current?.load();
            setState("idle");
            play();
          }}
        >
          {t("app.retry")}
        </button>
      </div>
      <div
        className="progress"
        role="slider"
        tabIndex={0}
        aria-label={t("stream.progressLabel")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(frac * 100)}
        aria-valuetext={t("stream.progressValue", {
          current: formatClock(time),
          total: length ? formatClock(length) : "–:––",
        })}
        {...bar}
      >
        <div className="track">
          <div className="fill" ref={fill} />
        </div>
      </div>
    </>
  );
  const tags = item.tags.length > 0 && (
    <p className="tags">
      {item.tags.map((tag) => (
        <a key={tag} href={`${tagPath(tag)}?lang=${p.locale}`}>
          #{tag}
        </a>
      ))}
    </p>
  );
  const label = t("stream.slideLabel", {
    title,
    type: t(typeKey(item.type)),
    current: p.position.current,
    total: p.position.total,
  });
  const share = (className: string) => (
    <ShareButton locale={p.locale} url={p.shareUrl} title={title} className={className} />
  );
  function speedBtn() {
    return (
      <button
        type="button"
        className={rate === 1 ? "fbtn fbtn-rate" : "fbtn fbtn-rate mod"}
        aria-label={t("player.speedButton", { rate: speed })}
        onClick={p.onSpeed}
      >
        {speed}
      </button>
    );
  }
  function soundBtn() {
    return (
      <button
        type="button"
        className="fbtn"
        aria-label={t(muted ? "reel.unmute" : "reel.mute")}
        onClick={p.onSound}
      >
        <Icon name={muted ? "volOff" : "vol"} size={24} />
      </button>
    );
  }
  function ppBtn() {
    return (
      <button
        type="button"
        className="fbtn"
        aria-label={t(playing ? "reel.pause" : state === "ended" ? "stream.replay" : "reel.play")}
        onClick={() => (playing ? v.current?.pause() : play())}
      >
        <Icon name={playing ? "pause" : "play"} size={24} filled />
      </button>
    );
  }
  const infoBtn = (className: string) => (
    <button type="button" className={className} aria-label={t("stream.info")} onClick={p.onInfo}>
      <Icon name="info" size={24} />
    </button>
  );

  if (reel) {
    return (
      <section
        className={active ? "slide pl is-active" : "slide pl"}
        data-id={item.id}
        data-pl=""
        data-step=""
        data-state={state}
        role="group"
        aria-roledescription={t("stream.label")}
        aria-label={label}
      >
        <div className="stage">
          <div className="clip">
            {media}
            <div className="clip-scrim" />
            <div className="meta">
              <h2>{title}</h2>
              {item.description && <p className="desc">{item.description}</p>}
              {tags}
            </div>
            {p.hint && (
              <div className="hint show" aria-hidden="true">
                <span>{p.hint}</span>
              </div>
            )}
            {overlay}
          </div>
          <div className="rail" role="group" aria-label={t("stream.actionsLabel")}>
            {speedBtn()}
            {soundBtn()}
            {ppBtn()}
            {share("fbtn")}
            {infoBtn("fbtn")}
          </div>
        </div>
      </section>
    );
  }
  return (
    <article
      className={active ? "fcard vcard pl is-active" : "fcard vcard pl"}
      data-id={item.id}
      data-pl=""
      data-step=""
      data-state={state}
      aria-label={label}
    >
      <div className="vframe">
        {media}
        {overlay}
      </div>
      <div className="vrow">
        <div className="vctl" role="group" aria-label={t("stream.actionsLabel")}>
          {ppBtn()}
          {soundBtn()}
          {speedBtn()}
        </div>
        <div className="row-btns">
          {infoBtn("icon-btn")}
          {share("icon-btn")}
        </div>
      </div>
      <div className="vbody">
        <h2>{title}</h2>
        <p className="vmeta">
          <time dateTime={item.date}>{formatDate(item.date, p.locale)}</time>
          {item.durationMs !== null && <> · {formatDuration(item.durationMs)}</>}
        </p>
        {item.description && <p className="desc">{item.description}</p>}
        {tags}
      </div>
    </article>
  );
}
