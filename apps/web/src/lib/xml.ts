// In XML 1.0 erlaubt: Tab, LF, CR und die Bereiche unten; alles andere (Steuerzeichen, ungepaarte Surrogate, U+FFFE/F) fällt weg.
// eslint-disable-next-line no-control-regex -- die Zeichenklasse nennt Steuerzeichen absichtlich
const FORBIDDEN = /[^\u0009\u000A\u000D -퟿-�\u{10000}-\u{10FFFF}]/gu;
const ENTITY: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};
const BAD_NAME = "invalid_xml_name"; // Code, kein Anzeigetext
const NAME = /^[a-z][a-zA-Z0-9]*(:[a-z][a-zA-Z0-9]*)?$/;

/** Klartext für Text und Attribute. Kein CDATA, daher kein "]]>"-Ausbruch möglich. */
export const esc = (s: string): string =>
  s.replace(FORBIDDEN, "").replace(/[&<>"']/g, (c) => ENTITY[c]!);

/** Element aus fertigem XML (inner); Attribute werden immer escaped, Namen kommen nur aus dem Code. */
export function el(
  name: string,
  attrs: Record<string, string | number> = {},
  inner?: string,
): string {
  if (!NAME.test(name)) throw new Error(BAD_NAME);
  const a = Object.entries(attrs).map(([k, v]) => {
    if (!NAME.test(k)) throw new Error(BAD_NAME);
    return ` ${k}="${esc(String(v))}"`;
  });
  return inner === undefined
    ? `<${name}${a.join("")}/>`
    : `<${name}${a.join("")}>${inner}</${name}>`;
}

/** Textelement; ohne Text (null, undefined, leer oder nur verbotene Zeichen) gar kein Element. */
export function tag(
  name: string,
  text: string | number | null | undefined,
  attrs: Record<string, string | number> = {},
): string {
  const t = text === null || text === undefined ? "" : esc(String(text));
  return t === "" ? "" : el(name, attrs, t);
}
