import { useEffect, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { formatRate, stepRate } from "./player.ts";
import type { StreamItem } from "./stream.ts";

/**
 * Gemeinsamer Wiedergabezustand aller Beitragskarten einer Seite: Ton (Autoplay bleibt stumm, Tippen schaltet), ein Tempo für
 * Video und Reel, ein eigenes für Podcast, Sheets (Tempo, Info) und die Ansage für Screenreader. Seiten ohne Autoplay starten mit Ton.
 */
export function usePlayback(locale: Locale, startMuted = true) {
  const t = createT(locale);
  const [muted, setMuted] = useState(startMuted);
  const [rate, setRate] = useState(1);
  const [audioRate, setAudioRate] = useState(1);
  const [sheet, setSheet] = useState<"speed" | StreamItem | null>(null);
  const [flash, setFlash] = useState<{ id: string; sound: "on" | "off" } | null>(null);
  const [say, setSay] = useState("");
  useEffect(() => {
    if (!flash) return;
    const id = window.setTimeout(() => setFlash(null), 650);
    return () => clearTimeout(id);
  }, [flash]);
  const toggleSound = (id: string | null) => {
    const next = !muted;
    setMuted(next);
    if (id) setFlash({ id, sound: next ? "off" : "on" });
    setSay(t(next ? "stream.soundOff" : "stream.soundOn"));
  };
  const stepSpeed = (dir: -1 | 1) => {
    const next = stepRate(rate, dir);
    setRate(next);
    setSay(
      t("player.speedChanged", {
        rate: t("player.speedValue", { rate: formatRate(next, locale) }),
      }),
    );
  };
  return {
    muted,
    rate,
    setRate,
    audioRate,
    setAudioRate,
    sheet,
    setSheet,
    flash,
    say,
    announce: setSay,
    toggleSound,
    stepSpeed,
  };
}
