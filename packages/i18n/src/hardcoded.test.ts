import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { messages } from "./index.ts";

const webSrc = fileURLToPath(new URL("../../../apps/web/src", import.meta.url));
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.(tsx?|astro)$/.test(e.name) && !/\.(test|d)\.ts$/.test(e.name))
    .map((e) => join(e.parentPath, e.name));

const keys = new Set<string>();
(function walk(o: object, prefix = "") {
  for (const [k, v] of Object.entries(o))
    if (typeof v === "string") keys.add(prefix + k);
    else walk(v as object, `${prefix}${k}.`);
})(messages.de);

/** Sprachnamen stehen bewusst in der eigenen Sprache (Switchers.astro), unabhängig von der Oberflächensprache. */
const AUTONYMS = new Set(["Deutsch", "English"]);

/** Entfernt {…}-Ausdrücke (auch verschachtelt); null, wenn Klammern nicht zusammenpassen (Ausdruck mit Markup). */
const withoutExpressions = (text: string) => {
  let rest = text;
  for (let prev = ""; prev !== rest;) [prev, rest] = [rest, rest.replace(/\{[^{}]*\}/g, " ")];
  return /[{}]/.test(rest) ? null : rest;
};

/** Sichtbarer Text und Attribute (title, aria-label, placeholder, alt), die nicht über t() laufen. */
export function hardcoded(source: string): string[] {
  const markup = source
    .replace(/^---[\s\S]*?\n---/, "") // Astro-Frontmatter
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}|<!--[\s\S]*?-->/g, "");
  const found: string[] = [];
  // Textknoten: hinter einem Tag (nicht hinter Generics wie useState<T>); {…}-Ausdrücke zählen nicht mit,
  // der Text daneben schon ("Hallo {name}"); Symbole/Entities zählen nicht.
  for (const m of markup.matchAll(
    /(?<![\w$])<\/?[A-Za-z][^<>]*(?:=>[^<>]*)*(?<![=-])>([^<>]+)(?=<[/A-Za-z])/g,
  ))
    if (/\p{L}{2}/u.test(withoutExpressions(m[1]!)?.replace(/&\w+;/g, "") ?? ""))
      found.push(m[1]!.trim());
  for (const m of markup.matchAll(/\b(?:title|aria-label|placeholder|alt)="([^"]*\p{L}[^"]*)"/gu))
    if (!keys.has(m[1]!)) found.push(m[1]!); // ein Übersetzungsschlüssel als Prop ist kein Text
  // Attribute und Kinder als String-Literal im Ausdruck: placeholder={"…"}, <p>{'…'}</p>
  for (const m of markup.matchAll(
    /\b(?:title|aria-label|placeholder|alt)=\{\s*(["'`])((?:(?!\1|\$\{).)*\p{L}(?:(?!\1|\$\{).)*)\1\s*\}|>\s*\{\s*(["'`])((?:(?!\3|\$\{).)*\p{L}{2}(?:(?!\3|\$\{).)*)\3\s*\}\s*</gu,
  )) {
    const text = m[2] ?? m[4]!;
    if (!keys.has(text)) found.push(text);
  }
  // Fehlermeldungen als Klartext: new Error("…"), setError("…"), setMessage("…"), setHint/setStatus("…"), alert("…"), toast("…")
  for (const m of source.matchAll(
    /(?:new\s+\w*Error|\bset(?:Form)?(?:Error|Message|Hint|Status)|\b(?:alert|toast(?:\.\w+)?))\(\s*(["'`])((?:(?!\1).)*\p{L}{2}(?:(?!\1).)*)\1/gu,
  ))
    found.push(m[2]!);
  return found.filter((text) => !AUTONYMS.has(text));
}

describe("hartkodierte Texte", () => {
  it("erkennt Textknoten und Attribute, lässt t()-Ausdrücke durch", () => {
    expect(hardcoded("<p>Hallo Welt</p><p>{t('a.b')}</p>")).toEqual(["Hallo Welt"]);
    expect(
      hardcoded('<img alt="Logo" /><input placeholder="Name" aria-label={t("a.b")} />'),
    ).toEqual(["Logo", "Name"]);
    expect(hardcoded("<p>Hallo {name}</p><p>{x} Nachricht</p><p>{t('a')} {n}</p>")).toEqual([
      "Hallo {name}",
      "{x} Nachricht",
    ]);
    expect(hardcoded("<p>{ok && <b>{t('a')}</b>}</p><p>{n}</p><p>© {year}</p>")).toEqual([]);
    expect(
      hardcoded(
        'throw new Error("Kaputt");setError(\'Falsch\');setError(t("errors.server"));setHint("Tipp");setStatus(\'Lauf\')',
      ),
    ).toEqual(["Kaputt", "Falsch", "Tipp", "Lauf"]);
    expect(
      hardcoded('<input placeholder={"Name"} aria-label={\'Suche\'} title={t("a.b")} />'),
    ).toEqual(["Name", "Suche"]);
    expect(hardcoded("<p>{'Hallo'}</p><p>{`Welt`}</p><p>{'a.b'}</p><p>{t('a.b')}</p>")).toEqual([
      "Hallo",
      "Welt",
    ]);
    expect(
      hardcoded('alert("Achtung");toast("Fertig");toast.error(\'Mist\');alert(t("a.b"))'),
    ).toEqual(["Achtung", "Fertig", "Mist"]);
    expect(hardcoded("<p><b>{t('a')}</b>Rest</p><br/>Zeile<i/>")).toEqual(["Rest", "Zeile"]);
    expect(hardcoded("<a>Deutsch</a><a>English</a>")).toEqual([]); // Autonyme
    expect(
      hardcoded("---\nconst a = 1 > 0 && 2 < 3;\n---\n<p>{t('x')}</p><style>a > b {}</style>"),
    ).toEqual([]);
  });

  it("apps/web/src enthält keinen Text und keine Attribute ohne t()", () => {
    const all = files(webSrc);
    expect(all.length).toBeGreaterThan(0);
    const offenders = all.flatMap((f) =>
      hardcoded(readFileSync(f, "utf8")).map((text) => `${f.slice(webSrc.length + 1)}: ${text}`),
    );
    expect(offenders).toEqual([]);
  });
});
