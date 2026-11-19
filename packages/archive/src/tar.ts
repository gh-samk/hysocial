// Minimaler ustar-Writer/-Reader als Streams. Der Reader akzeptiert nur, was der Writer erzeugt:
// reguläre Dateien (Typ "0"), kurze Namen im Feld "name" (kein prefix, keine PAX/GNU-Erweiterungen).
import { Buffer } from "node:buffer";

export type ArchiveErrorCode =
  | "format" // kaputter oder nicht unterstützter TAR-Aufbau
  | "path" // unzulässiger Name
  | "limit" // Größen-/Anzahlgrenze
  | "truncated"
  | "checksum"
  | "manifest"
  | "version";

export class ArchiveError extends Error {
  constructor(
    readonly code: ArchiveErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ArchiveError";
  }
}

const BLOCK = 512;
const NAME_BYTES = 100;
const OCTAL_MAX = 8 ** 11 - 1; // größer: base-256 im Size-Feld
const TRAILING_ZERO_MAX = 1024 * 1024;

export interface TarFile {
  name: string;
  size: number;
  mtime?: Date;
  source: AsyncIterable<Uint8Array> | Iterable<Uint8Array>;
}

export interface TarLimits {
  maxEntries: number;
  maxEntrySize: number;
  maxTotalSize: number;
}

export interface ReadEntry {
  name: string;
  size: number;
  /** Genau einmal lesbar; ungelesene Reste überspringt der Reader beim Weiterschalten. */
  body: AsyncIterable<Buffer>;
}

const utf8 = new TextDecoder("utf-8", { fatal: true });

/** Wirft bei jedem Namen, der kein sicherer relativer Pfad ist. Unicode ist erlaubt. */
export function checkName(name: string): void {
  const bytes = Buffer.byteLength(name, "utf8");
  if (bytes === 0 || bytes > NAME_BYTES) throw new ArchiveError("path", "Name leer oder zu lang");
  if (name.startsWith("/") || /^[A-Za-z]:/.test(name))
    throw new ArchiveError("path", "Absoluter Pfad");
  if (name.includes("\\")) throw new ArchiveError("path", "Backslash im Namen");
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) throw new ArchiveError("path", "Steuerzeichen im Namen");
  }
  for (const seg of name.split("/"))
    if (seg === "" || seg === "." || seg === "..")
      throw new ArchiveError("path", "Ungültiges Pfadsegment");
}

function writeHeader(name: string, size: number, mtime: Date): Buffer {
  const h = Buffer.alloc(BLOCK);
  h.write(name, 0, NAME_BYTES, "utf8");
  h.write("0000644\0", 100, "latin1");
  h.write("0000000\0", 108, "latin1");
  h.write("0000000\0", 116, "latin1");
  if (size <= OCTAL_MAX) h.write(size.toString(8).padStart(11, "0") + "\0", 124, "latin1");
  else {
    h[124] = 0x80;
    h.writeBigUInt64BE(BigInt(size), 128);
  }
  const t = Math.max(0, Math.floor(mtime.getTime() / 1000));
  h.write(Math.min(t, OCTAL_MAX).toString(8).padStart(11, "0") + "\0", 136, "latin1");
  h.fill(0x20, 148, 156);
  h[156] = 0x30;
  h.write("ustar\0", 257, "latin1");
  h.write("00", 263, "latin1");
  let sum = 0;
  for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, "latin1");
  return h;
}

/** Streamt das Archiv; die Quelle jeder Datei muss exakt `size` Bytes liefern, sonst Abbruch. */
export async function* writeArchive(
  files: Iterable<TarFile> | AsyncIterable<TarFile>,
): AsyncGenerator<Buffer> {
  const names = new Set<string>();
  for await (const f of files) {
    checkName(f.name);
    if (names.has(f.name)) throw new ArchiveError("path", "Doppelter Name");
    names.add(f.name);
    if (!Number.isSafeInteger(f.size) || f.size < 0)
      throw new ArchiveError("limit", "Ungültige Größe");
    yield writeHeader(f.name, f.size, f.mtime ?? new Date(0));
    let n = 0;
    for await (const chunk of f.source) {
      n += chunk.length;
      if (n > f.size) throw new ArchiveError("format", "Quelle liefert mehr als angekündigt");
      yield Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    }
    if (n !== f.size) throw new ArchiveError("truncated", "Quelle liefert weniger als angekündigt");
    const pad = (BLOCK - (n % BLOCK)) % BLOCK;
    if (pad) yield Buffer.alloc(pad);
  }
  yield Buffer.alloc(BLOCK * 2);
}

/** Pull-Puffer über den Eingabestrom; hält immer nur einen Chunk. */
class Bytes {
  private buf: Buffer = Buffer.alloc(0);
  private it: AsyncIterator<Uint8Array>;
  constructor(input: AsyncIterable<Uint8Array>) {
    this.it = input[Symbol.asyncIterator]();
  }
  private async fill(): Promise<boolean> {
    while (this.buf.length === 0) {
      const r = await this.it.next();
      if (r.done) return false;
      this.buf = Buffer.from(r.value.buffer, r.value.byteOffset, r.value.byteLength);
    }
    return true;
  }
  /** Bis zu `max` Bytes, mindestens eins; kopiert nicht. */
  async chunk(max: number): Promise<Buffer> {
    if (!(await this.fill())) throw new ArchiveError("truncated", "Archiv abgeschnitten");
    const c = this.buf.subarray(0, max);
    this.buf = this.buf.subarray(c.length);
    return c;
  }
  async exact(n: number): Promise<Buffer> {
    const out = Buffer.allocUnsafe(n);
    for (let at = 0; at < n;) at += (await this.chunk(n - at)).copy(out, at);
    return out;
  }
  /** Rest des Stroms muss aus Nullbytes bestehen (Padding vieler tar-Programme). */
  async onlyZerosLeft(): Promise<void> {
    let seen = 0;
    while (await this.fill()) {
      seen += this.buf.length;
      if (seen > TRAILING_ZERO_MAX || !isZero(this.buf))
        throw new ArchiveError("format", "Daten nach dem Archivende");
      this.buf = Buffer.alloc(0);
    }
  }
  async close(): Promise<void> {
    await this.it.return?.();
  }
}

const isZero = (b: Uint8Array) => b.every((x) => x === 0);

function octal(field: Buffer, what: string): number {
  const s = field.toString("latin1").replace(/[\0 ]+$/, "");
  if (!/^[0-7]+$/.test(s)) throw new ArchiveError("format", `${what}: ungültiges Oktalfeld`);
  return parseInt(s, 8);
}

function parseSize(h: Buffer): number {
  if (h[124]! & 0x80) {
    if (h[124] !== 0x80) throw new ArchiveError("format", "Größe: negativ oder ungültig");
    const v = BigInt(`0x${h.subarray(125, 136).toString("hex")}`);
    if (v > BigInt(Number.MAX_SAFE_INTEGER)) throw new ArchiveError("limit", "Größe zu groß");
    return Number(v);
  }
  return octal(h.subarray(124, 136), "Größe");
}

function parseHeader(h: Buffer): { name: string; size: number } {
  let sum = 0;
  for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 0x20 : h[i]!;
  if (octal(h.subarray(148, 156), "Prüfsumme") !== sum)
    throw new ArchiveError("format", "Header-Prüfsumme falsch");
  if (h.toString("latin1", 257, 263) !== "ustar\0" || h.toString("latin1", 263, 265) !== "00")
    throw new ArchiveError("format", "Kein ustar-Header");
  const type = String.fromCharCode(h[156]!);
  if (type !== "0") {
    const ext = "xgLK".includes(type) ? "PAX/GNU-Erweiterung" : `Typ ${JSON.stringify(type)}`;
    throw new ArchiveError("format", `${ext} nicht erlaubt (nur reguläre Dateien)`);
  }
  if (!isZero(h.subarray(157, 257))) throw new ArchiveError("format", "Linkname gesetzt");
  if (!isZero(h.subarray(345, 500))) throw new ArchiveError("format", "prefix nicht erlaubt");
  const nul = h.subarray(0, NAME_BYTES).indexOf(0);
  const end = nul < 0 ? NAME_BYTES : nul;
  if (!isZero(h.subarray(end, NAME_BYTES))) throw new ArchiveError("path", "Nullbyte im Namen");
  let name: string;
  try {
    name = utf8.decode(h.subarray(0, end));
  } catch {
    throw new ArchiveError("path", "Name ist kein gültiges UTF-8");
  }
  checkName(name);
  return { name, size: parseSize(h) };
}

/** Liefert Einträge nacheinander; bricht beim ersten Fehler ab und schließt den Eingabestrom. */
export async function* readEntries(
  input: AsyncIterable<Uint8Array>,
  limits: TarLimits,
): AsyncGenerator<ReadEntry> {
  const r = new Bytes(input);
  try {
    const names = new Set<string>();
    let total = 0;
    for (;;) {
      const h = await r.exact(BLOCK);
      if (isZero(h)) {
        if (!isZero(await r.exact(BLOCK))) throw new ArchiveError("format", "Endblock fehlerhaft");
        await r.onlyZerosLeft();
        return;
      }
      const { name, size } = parseHeader(h);
      if (names.size >= limits.maxEntries) throw new ArchiveError("limit", "Zu viele Einträge");
      if (size > limits.maxEntrySize) throw new ArchiveError("limit", "Eintrag zu groß");
      total += size;
      if (total > limits.maxTotalSize) throw new ArchiveError("limit", "Archiv zu groß");
      if (names.has(name)) throw new ArchiveError("path", "Doppelter Name");
      names.add(name);
      let remaining = size;
      yield {
        name,
        size,
        body: (async function* () {
          while (remaining > 0) {
            const c = await r.chunk(remaining);
            remaining -= c.length;
            yield c;
          }
        })(),
      };
      while (remaining > 0) remaining -= (await r.chunk(remaining)).length;
      const pad = (BLOCK - (size % BLOCK)) % BLOCK;
      if (pad && !isZero(await r.exact(pad)))
        throw new ArchiveError("format", "Padding fehlerhaft");
    }
  } finally {
    await r.close();
  }
}
