import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const markdownFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? markdownFiles(p) : p.endsWith(".md") ? [p] : [];
  });

/** Text ohne Codeblöcke und Inline-Code: dort stehen Platzhalter wie <release>, keine Links. */
const prose = (file: string) =>
  readFileSync(file, "utf8")
    .replace(/^(```|~~~)[\s\S]*?^\1/gm, "")
    .replace(/`[^`\n]*`/g, "");

/** GitHub-Anker: klein, Formatierung weg, nur Buchstaben/Ziffern/Bindestrich/Unterstrich, Leerzeichen zu Bindestrich. */
const slug = (h: string) =>
  h
    .replace(/[`*_~]|\[([^\]]*)\]\([^)]*\)/g, "$1")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");

const anchors = (file: string) => {
  const seen = new Map<string, number>();
  const out = new Set<string>();
  for (const m of prose(file).matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) {
    const s = slug(m[1]!);
    const n = seen.get(s) ?? 0;
    seen.set(s, n + 1);
    out.add(n ? `${s}-${n}` : s);
  }
  return out;
};

/** Alle kaputten relativen Links und Anker als lesbare Zeilen. */
export function brokenLinks(files: string[]): string[] {
  const broken: string[] = [];
  for (const file of files) {
    for (const m of prose(file).matchAll(/\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      const target = m[1]!.replace(/^<|>$/g, "");
      if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) continue; // http, mailto, ...
      const [path = "", hash] = target.split("#");
      const dest = path ? resolve(dirname(file), decodeURI(path)) : file;
      const label = `${relative(root, file)}: ${target}`;
      if (!existsSync(dest)) broken.push(`${label} (Datei fehlt)`);
      else if (hash && dest.endsWith(".md") && !anchors(dest).has(decodeURI(hash).toLowerCase()))
        broken.push(`${label} (Anker fehlt)`);
    }
  }
  return broken;
}

describe("Dokumentation: Links", () => {
  it("README, README.en und docs/**/*.md haben keine kaputten relativen Links oder Anker", () => {
    const files = [join(root, "README.md"), join(root, "README.en.md"), ...markdownFiles(join(root, "docs"))];
    expect(files.length).toBeGreaterThan(10);
    expect(brokenLinks(files)).toEqual([]);
  });

  it("erkennt fehlende Datei und fehlenden Anker, ignoriert Codeblöcke und externe Links (Selbsttest)", () => {
    const dir = mkdtempSync(join(tmpdir(), "hy-links-"));
    writeFileSync(join(dir, "a.md"), "# Titel\n\n## Über uns\n");
    writeFileSync(
      join(dir, "b.md"),
      [
        "[ok](a.md#über-uns) [ok2](a.md#titel) [extern](https://example.org/x)",
        "[weg](fehlt.md) [anker](a.md#nope) [selbst](#nope2)",
        "```sh",
        "[im Codeblock](fehlt2.md)",
        "```",
      ].join("\n"),
    );
    expect(brokenLinks([join(dir, "b.md")]).map((l) => l.split(": ")[1])).toEqual([
      "fehlt.md (Datei fehlt)",
      "a.md#nope (Anker fehlt)",
      "#nope2 (Anker fehlt)",
    ]);
  });
});
