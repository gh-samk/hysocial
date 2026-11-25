import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { formatClock, formatRate, SKIP_BACK, SKIP_FORWARD, skipTo } from "../lib/player.ts";
import { SpeedSheet } from "./Sheet.tsx";
import { Icon } from "./ui.tsx";

type State = "idle" | "loading" | "playing" | "paused" | "ended" | "error";

/**
 * Podcast-Player, überall gleich (Folgenseite, Feed-Karte, Beitragsseite): Zeit mit Zeitleiste, Stopp, 15 s zurück,
 * Start/Pause, 30 s vor, Tempo. Startet nie von selbst (außer `autoStart` nach einer Geste des Besuchers), Position
 * und Tempo werden nicht gespeichert. Das Tempo gehört dem Aufrufer, damit es für alle Folgen gilt.
 */
export default function AudioPlayer({
  locale,
  title,
  src,
  durationMs,
  rate,
  onRate,
  autoStart = false,
}: {
  locale: Locale;
  title: string;
  src: string;
  durationMs: number | null;
  rate: number;
  onRate: (rate: number) => void;
  autoStart?: boolean;
}) {
  const t = createT(locale);
  const au = useRef<HTMLAudioElement>(null);
  const main = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<State>("idle");
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(durationMs === null ? Number.NaN : durationMs / 1000);
  const [msg, setMsg] = useState("");
  const [speedOpen, setSpeedOpen] = useState(false);

  const say = (s: State, text = "") => {
    setState(s);
    setMsg(text);
  };
  const play = () => {
    const a = au.current;
    if (!a) return;
    if (a.ended || state === "ended") a.currentTime = 0; // nach einem Sprung ans Ende meldet der Browser "ended" nicht sicher
    a.play().catch(() => a.error && say("error", t("player.loadError")));
  };
  useEffect(() => {
    if (au.current) au.current.defaultPlaybackRate = au.current.playbackRate = rate;
  }, [rate]);
  useEffect(() => {
    if (autoStart) play();
  }, []);
  // Der Hinweis "Lädt …" erscheint erst, wenn es länger als 300 ms dauert.
  useEffect(() => {
    if (state !== "loading") return;
    const id = window.setTimeout(() => setMsg(t("player.loading")), 300);
    return () => clearTimeout(id);
  }, [state]);

  const a = au.current;
  const err = state === "error";
  const playing = state === "playing" || (state === "loading" && !!a && !a.paused);
  const known = Number.isFinite(dur) && dur > 0;
  const frac = known ? Math.min(1, cur / dur) : 0;
  const total = known ? formatClock(dur) : "–:––";
  const speed = t("player.speedValue", { rate: formatRate(rate, locale) });

  // Ein Knopf, der sich durch die eigene Wirkung sperrt (Stopp, Zurück am Anfang, Vor am Ende), gibt den Fokus nicht ins Leere.
  const keepFocus = () =>
    requestAnimationFrame(() => document.activeElement === document.body && main.current?.focus());

  function jump(to: number) {
    if (!a) return;
    a.currentTime = to;
    setCur(to);
    setState((s) => (s === "ended" && to < dur ? "paused" : s));
    if (a.paused && known && to >= dur) say("ended", t("player.ended"));
    keepFocus();
  }

  return (
    <div
      className="aplayer"
      data-state={state}
      role="group"
      aria-label={t("player.groupLabel", { title })}
    >
      <audio
        ref={au}
        preload="metadata"
        src={src}
        onLoadedMetadata={(e) => {
          setDur(e.currentTarget.duration);
          e.currentTarget.playbackRate = rate;
        }}
        onTimeUpdate={(e) => setCur(e.currentTarget.currentTime)}
        onPlay={(e) => {
          document
            .querySelectorAll<HTMLMediaElement>("audio,video")
            .forEach((x) => x !== e.currentTarget && x.pause());
          setState(e.currentTarget.readyState >= 3 ? "playing" : "loading");
        }}
        onPlaying={() => say("playing")}
        onWaiting={(e) => !e.currentTarget.paused && setState("loading")}
        onPause={() => setState((s) => (s === "playing" || s === "loading" ? "paused" : s))}
        onEnded={() => say("ended", t("player.ended"))}
        onError={() => say("error", t("player.loadError"))}
      />
      <div className="ap-seekrow">
        <span className="ap-t" aria-hidden="true">
          {formatClock(cur)}
        </span>
        <input
          className="ap-seek"
          type="range"
          min={0}
          max={1000}
          step={1}
          value={Math.round(frac * 1000)}
          disabled={err || !known}
          aria-label={t("player.seekLabel")}
          aria-valuetext={t("player.seekValue", { current: formatClock(cur), total })}
          style={{ "--p": `${frac * 100}%` } as CSSProperties}
          onChange={(e) => jump((Number(e.target.value) / 1000) * dur)}
        />
        <span className="ap-t ap-tot" aria-hidden="true">
          {total}
        </span>
      </div>
      <div className="ap-ctl">
        <button
          type="button"
          className="apb"
          aria-label={t("player.stop")}
          disabled={err || (cur <= 0 && !playing)}
          onClick={() => {
            a?.pause();
            if (a) a.currentTime = 0;
            setCur(0);
            say("idle", t("player.stopped"));
            keepFocus();
          }}
        >
          <Icon name="stop" size={24} filled />
        </button>
        <button
          type="button"
          className="apb"
          aria-label={t("player.back", { seconds: SKIP_BACK })}
          disabled={err || cur <= 0}
          onClick={() => jump(skipTo(cur, -SKIP_BACK, dur))}
        >
          <Icon name="back15" size={24} />
        </button>
        <button
          type="button"
          ref={main}
          className="apb apb-main"
          aria-label={t(playing ? "reel.pause" : state === "ended" ? "player.replay" : "reel.play")}
          disabled={err}
          onClick={() => (playing ? a?.pause() : play())}
        >
          <Icon
            name={playing ? "pause" : state === "ended" ? "replay" : "play"}
            size={28}
            filled={state !== "ended"}
          />
        </button>
        <button
          type="button"
          className="apb"
          aria-label={t("player.forward", { seconds: SKIP_FORWARD })}
          disabled={err || state === "ended" || (known && cur >= dur)}
          onClick={() => jump(skipTo(cur, SKIP_FORWARD, dur))}
        >
          <Icon name="fwd30" size={24} />
        </button>
        <button
          type="button"
          className={rate === 1 ? "apb apb-rate" : "apb apb-rate mod"}
          aria-label={t("player.speedButton", { rate: speed })}
          onClick={() => setSpeedOpen(true)}
        >
          {speed}
        </button>
      </div>
      <div className="ap-msg">
        <span role="status">{msg}</span>
        {err && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              a?.load();
              say("idle");
            }}
          >
            {t("app.retry")}
          </button>
        )}
      </div>
      {speedOpen && (
        <SpeedSheet
          locale={locale}
          value={rate}
          onChange={onRate}
          onClose={() => setSpeedOpen(false)}
        />
      )}
    </div>
  );
}
