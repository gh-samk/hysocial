import { formatDuration } from "./format.ts";

/** Tempo-Stufen für Video, Reel und Podcast (Spezifikation 6.15). */
export const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export type Rate = (typeof RATES)[number];

/** Eine Stufe schneller (1) oder langsamer (-1); an den Enden bleibt der Wert. */
export function stepRate(rate: number, dir: -1 | 1): Rate {
  const i = RATES.findIndex((r) => r === rate);
  return RATES[Math.min(RATES.length - 1, Math.max(0, (i < 0 ? RATES.indexOf(1) : i) + dir))]!;
}

/** Zahl in der Schreibweise der Sprache (de "1,25", en "1.25"); das × steht im Text player.speedValue. */
export const formatRate = (rate: number, locale: string) =>
  new Intl.NumberFormat(locale).format(rate);

export const SKIP_BACK = 15;
export const SKIP_FORWARD = 30;

/** Neue Position nach einem Sprung, geklemmt auf 0 bis Dauer; ohne bekannte Dauer nur nach unten geklemmt. */
export function skipTo(current: number, delta: number, duration: number): number {
  const to = Math.max(0, current + delta);
  return Number.isFinite(duration) && duration > 0 ? Math.min(duration, to) : to;
}

/** m:ss bzw. h:mm:ss in Sekunden; ohne gültige Zahl ein Platzhalter. */
export const formatClock = (seconds: number) =>
  Number.isFinite(seconds) ? formatDuration(seconds * 1000) : "–:––";

/** Aktiv wird das Element mit dem größten Sichtanteil ab 50 %; bei Gleichstand das erste in `order`. */
export function pickActive(
  ratios: ReadonlyMap<string, number>,
  order: readonly string[],
): string | null {
  let best: string | null = null;
  let max = 0.4999;
  for (const id of order) {
    const r = ratios.get(id) ?? 0;
    if (r > max) {
      best = id;
      max = r;
    }
  }
  return best;
}

/** Autoplay nur, wenn die Instanz es erlaubt und weder reduzierte Bewegung noch Datensparmodus gelten. */
export const autoplayAllowed = (o: {
  instance: boolean;
  reducedMotion: boolean;
  saveData: boolean;
}) => o.instance && !o.reducedMotion && !o.saveData;

/** Nachbarn (Abstand 1) laden vor, im Datensparmodus nur das aktive Element. */
export const isNear = (index: number, active: number, saveData: boolean) =>
  active >= 0 && (saveData ? index === active : Math.abs(index - active) <= 1);

/** Tastatur am Fortschrittsregler: Pfeile ±5 %, Home und Ende; sonst null. */
export function seekKey(key: string, fraction: number): number | null {
  const next = { ArrowRight: fraction + 0.05, ArrowLeft: fraction - 0.05, Home: 0, End: 1 }[key];
  return next === undefined ? null : Math.min(1, Math.max(0, next));
}

/** Index des Schritts (Folie oder Karte), bei dem der Container gerade steht: der letzte, dessen Oberkante oben liegt. */
export function stepIndex(tops: readonly number[], scrollTop: number): number {
  let at = 0;
  tops.forEach((top, i) => {
    if (top <= scrollTop + 8) at = i;
  });
  return at;
}
