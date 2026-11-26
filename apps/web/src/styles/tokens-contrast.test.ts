import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

type Tokens = Record<string, string>;

/** Deklarationen je Selektor (Komma-Listen aufgeteilt); @media-Hüllen spielen keine Rolle, die Selektoren unterscheiden Hell/Dunkel. */
const bySelector = new Map<string, Tokens>();
for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const decls: Tokens = {};
  // nur Hex-Farben: der erste :root-Block trägt zusätzlich Schrift-, Abstands- und Bewegungstokens
  for (const d of m[2]!.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) decls[d[1]!] = d[2]!;
  for (const sel of m[1]!.split(",").map((s) => s.replace(/\s+/g, " ").trim())) {
    bySelector.set(sel, { ...bySelector.get(sel), ...decls });
  }
}

/** Alle Selektoren einer Gruppe müssen vorkommen und dieselben Werte tragen (System-Dunkel = erzwungenes Dunkel). */
function group(selectors: string[]): Tokens {
  const found = selectors.map((s) => {
    const tokens = bySelector.get(s);
    if (!tokens) throw new Error(`Selektor fehlt in tokens.css: ${s}`);
    return tokens;
  });
  for (const f of found) expect(f).toEqual(found[0]);
  return found[0]!;
}

const SKINS = ["standard", "warm", "kontrast"] as const;
const SYS = ':root:not([data-theme="light"])';
const FORCED = ':root[data-theme="dark"]';

function tokens(skin: (typeof SKINS)[number], mode: "light" | "dark"): Tokens {
  const base =
    mode === "light" ? group([":root", ':root[data-theme="light"]']) : group([SYS, FORCED]);
  if (skin === "standard") return base;
  const own =
    mode === "light"
      ? group([`[data-skin="${skin}"]`])
      : group([
          `${SYS}[data-skin="${skin}"]`,
          `${SYS} [data-skin="${skin}"]`,
          `${FORCED}[data-skin="${skin}"]`,
          `${FORCED} [data-skin="${skin}"]`,
        ]);
  return { ...base, ...own };
}

/** WCAG 2.x relative Luminanz (Formel wie docs/design/m3-spec.md 6.2). */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = 4.5;
const UI = 3;
// Die 30 Paare aus m3-spec.md 6.2 plus die drei Paare auf --accent-soft aus m5-spec.md Abschnitt 2 (Vordergrund, Hintergrund, Grenze).
const PAIRS: [string, string, number][] = [
  ...(["bg", "surface", "sunken"] as const).flatMap((bg): [string, string, number][] => [
    ["text", bg, TEXT],
    ["text-muted", bg, TEXT],
    ["accent", bg, TEXT],
    ["border-strong", bg, UI],
    ["focus-ring", bg, UI],
  ]),
  ["accent-hover", "bg", TEXT],
  ["accent-hover", "surface", TEXT],
  ["on-accent", "accent", TEXT],
  ["on-accent", "accent-hover", TEXT],
  ...(["danger", "success", "warning"] as const).flatMap((s): [string, string, number][] => [
    [s, "bg", TEXT],
    [s, "surface", TEXT],
    [s, `${s}-bg`, TEXT],
  ]),
  ["accent", "sunken", UI], // Balken auf Grund
  ["accent", "surface", UI], // Auswahlrand, Balken
  ["accent", "accent-soft", TEXT], // aktive Navigation, Auswahlkarten
  ["text", "accent-soft", TEXT],
  ["text-muted", "accent-soft", TEXT],
];

describe("tokens.css Kontrast (WCAG 2.x)", () => {
  it("prüft 33 Paare je Variante", () => {
    expect(PAIRS.length).toBe(33);
    expect(new Set(PAIRS.map(([f, b, min]) => `${f}|${b}|${min}`)).size).toBe(PAIRS.length);
  });

  it("kennt die Referenzwerte der Spezifikation (Standard hell: Text auf Grund 16,2)", () => {
    const t = tokens("standard", "light");
    expect(contrast(t.text!, t.bg!)).toBeCloseTo(16.2, 1);
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 5);
  });

  for (const skin of SKINS)
    for (const mode of ["light", "dark"] as const)
      describe(`${skin} ${mode}`, () => {
        const t = tokens(skin, mode);
        it.each(PAIRS)("%s auf %s >= %s", (fg, bg, min) => {
          const [f, b] = [t[fg], t[bg]];
          expect(f, `Token --${fg}`).toMatch(/^#[0-9a-f]{6}$/);
          expect(b, `Token --${bg}`).toMatch(/^#[0-9a-f]{6}$/);
          expect(contrast(f!, b!), `${fg} ${f} auf ${bg} ${b}`).toBeGreaterThanOrEqual(min);
        });
      });

  it("Skins überschreiben nur Farb-Tokens (kein Schrift-, Abstands- oder Schattentoken)", () => {
    for (const skin of ["warm", "kontrast"])
      for (const sel of [`[data-skin="${skin}"]`, `${SYS}[data-skin="${skin}"]`])
        for (const name of Object.keys(bySelector.get(sel)!))
          expect(name, `${skin}: --${name}`).not.toMatch(
            /^(font|text-(xs|sm|base|lg|xl|2xl)$|space|radius|shadow|scrim|dur)/,
          );
  });
});
