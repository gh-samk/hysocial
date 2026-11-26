import { useEffect, useRef, useState } from "react";
import { createT } from "@hysocial/i18n";
import { formatDuration } from "../lib/format.ts";
import { typeKey } from "../lib/media.ts";
import { formatClock, formatRate, seekKey } from "../lib/player.ts";
import type { VideoItem } from "../lib/stream.ts";
import { ActionRow, Tags, type PostCtx } from "./PostParts.tsx";
import { Icon } from "./ui.tsx";

type VState = "idle" | "playing" | "paused" | "ended" | "error";

export type VideoProps = {
  ctx: PostCtx;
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
  /** Hinweistext im Bild (nur Reel, kurz nach dem Start), sonst null. */
  hint: string | null;
  onSound: () => void;
  onSpeed: () => void;
  onInfo: () => void;
};

type IconName = "play" | "pause" | "vol" | "volOff" | "maximize" | "minimize";
function IconBtn({ icon, text, onClick }: { icon: IconName; text: string; onClick: () => void }) {
  return (
    <button type="button" className="iconbtn" aria-label={text} data-tip={text} onClick={onClick}>
      <Icon name={icon} size={24} />
    </button>
  );
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
type FullscreenVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/**
 * Video (16:9) und Reel (9:16; mobil Vollbild-Folie mit Text im Bild): Bühne mit Player-Leiste (Wiedergabe, Ton, Tempo, Vollbild, Zeit),
 * darunter Text und Aktionszeile. Zustände: idle, playing, paused, ended, error. Kein loop, kein Wechsel nach dem Ende.
 * Gespielt wird nur, wenn `active` gilt.
 */
export default function FeedVideo(p: VideoProps) {
  const { item, active, near, muted, rate, canAuto, ctx } = p;
  const { locale } = ctx;
  const t = createT(locale);
  const v = useRef<HTMLVideoElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const seekEl = useRef<HTMLDivElement>(null);
  const hadSrc = useRef(near);
  const [state, setState] = useState<VState>("idle");
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(item.durationMs === null ? 0 : item.durationMs / 1000);
  const [full, setFull] = useState(false);

  const show = (f: number) => seekEl.current?.style.setProperty("--p", String(clamp01(f)));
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
  // Vollbild beendet (Knopf, Esc, Wischen): Symbol zurücksetzen.
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === stage.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const toggleFull = () => {
    const st = stage.current;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (st?.requestFullscreen) st.requestFullscreen().catch(() => {});
    else (v.current as FullscreenVideo | null)?.webkitEnterFullscreen?.(); // iOS Safari: nur das Video-Element
  };

  const seek = (f: number) => {
    const el = v.current;
    if (!el?.duration) return;
    el.currentTime = clamp01(f) * el.duration;
    show(f);
    setTime(el.currentTime);
    if (el.currentTime < el.duration) setState((s) => (s === "ended" ? "paused" : s));
  };
  const frac = length ? clamp01(time / length) : 0;
  const at = (e: React.PointerEvent<HTMLDivElement>) =>
    (e.clientX - e.currentTarget.getBoundingClientRect().left) / e.currentTarget.offsetWidth;
  const bar = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      e.currentTarget.classList.add("drag");
      seek(at(e));
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) =>
      e.currentTarget.classList.contains("drag") && seek(at(e)),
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
  const speed = t("player.speedValue", { rate: formatRate(rate, locale) });
  const tap = () => (playing ? p.onSound() : play());
  const rateLabel = t("player.speedButton", { rate: speed });
  const fsLabel = t(full ? "stream.fullscreenExit" : "stream.fullscreen");
  const label = t("stream.slideLabel", {
    title,
    type: t(typeKey(item.type)),
    current: p.position.current,
    total: p.position.total,
  });
  return (
    <article
      className={active ? "post pl is-active" : "post pl"}
      data-type={item.type}
      data-id={item.id}
      data-pl=""
      data-step=""
      data-state={state}
      role="group"
      aria-roledescription={t("stream.label")}
      aria-label={label}
    >
      <div className="stage" data-ratio={item.type} data-state={state} ref={stage}>
        <video
          ref={v}
          src={near ? item.src : undefined}
          poster={item.poster ?? undefined}
          preload={active ? "auto" : "metadata"}
          playsInline
          tabIndex={-1}
          aria-hidden="true"
          onPlay={(e) => {
            if (!e.currentTarget.muted)
              document.querySelectorAll("audio").forEach((a) => a.pause());
            setState("playing");
          }}
          onPause={(e) =>
            !e.currentTarget.ended && setState((s) => (s === "playing" ? "paused" : s))
          }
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
        <button type="button" className="tap" aria-label={tapLabel} onClick={tap}>
          <span className={p.soundFlash ? "big flash" : "big"} aria-hidden="true">
            <Icon name={flashIcon} size={36} />
          </span>
        </button>
        {p.hint && (
          <div className="hint show" aria-hidden="true">
            <span>{p.hint}</span>
          </div>
        )}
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
        <div className="pbar" role="group" aria-label={t("stream.actionsLabel")}>
          <IconBtn
            icon={playing ? "pause" : "play"}
            text={t(playing ? "reel.pause" : state === "ended" ? "stream.replay" : "reel.play")}
            onClick={() => (playing ? v.current?.pause() : play())}
          />
          <IconBtn
            icon={muted ? "volOff" : "vol"}
            text={t(muted ? "reel.unmute" : "reel.mute")}
            onClick={p.onSound}
          />
          <button
            type="button"
            className={rate === 1 ? "iconbtn rate" : "iconbtn rate ring"}
            aria-label={rateLabel}
            data-tip={rateLabel}
            onClick={p.onSpeed}
          >
            {speed}
          </button>
          <IconBtn icon={full ? "minimize" : "maximize"} text={fsLabel} onClick={toggleFull} />
          <span className="time" aria-hidden="true">
            {formatClock(time)}
            {item.durationMs !== null && ` / ${formatDuration(item.durationMs)}`}
          </span>
        </div>
        <div
          className="seek"
          ref={seekEl}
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
          <i />
        </div>
      </div>
      <div className="post-body">
        <h2 className="post-title">{title}</h2>
        {item.description && <p className="post-desc">{item.description}</p>}
        <Tags locale={locale} tags={item.tags} />
      </div>
      <ActionRow
        ctx={ctx}
        id={item.id}
        date={item.date}
        title={title}
        type={item.type}
        onInfo={p.onInfo}
      />
    </article>
  );
}
