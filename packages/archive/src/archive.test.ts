import { createHash, randomFillSync } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import {
  ArchiveError,
  manifestEntry,
  manifestSchema,
  readArchive,
  readEntries,
  writeArchive,
  type ArchiveLimits,
  type Manifest,
  type TarFile,
} from "./index.ts";

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const all = async (it: AsyncIterable<Buffer>) => {
  const out: Buffer[] = [];
  for await (const c of it) out.push(c);
  return out;
};
const collect = async (it: AsyncIterable<Buffer>) => Buffer.concat(await all(it));
const stream = (b: Buffer) => Readable.from([b]);
const TAR = { maxEntries: 100, maxEntrySize: 1 << 30, maxTotalSize: 1 << 30 };
const LIMITS: ArchiveLimits = { maxFileBytes: 1 << 20, maxTotalBytes: 4 << 20 };
const file = (name: string, data: Buffer): TarFile => ({ name, size: data.length, source: [data] });
const tarOf = async (files: TarFile[]) => Buffer.concat(await all(writeArchive(files)));
const readAll = async (b: Buffer, l = TAR) => {
  const out: [string, Buffer][] = [];
  for await (const e of readEntries(stream(b), l)) out.push([e.name, await collect(e.body)]);
  return out;
};

// Rohen Header bauen, damit auch Dinge entstehen, die der Writer nie erzeugt.
function raw(o: {
  name?: string;
  size?: number;
  type?: string;
  link?: string;
  magic?: string;
  prefix?: string;
  badSum?: boolean;
  nameBytes?: Buffer;
}) {
  const h = Buffer.alloc(512);
  (o.nameBytes ?? Buffer.from(o.name ?? "a")).copy(h, 0);
  h.write("0000644\0", 100);
  h.write((o.size ?? 0).toString(8).padStart(11, "0") + "\0", 124);
  h.fill(0x20, 148, 156);
  h.write(o.type ?? "0", 156);
  h.write(o.link ?? "", 157);
  h.write(o.magic ?? "ustar\x0000", 257, "latin1");
  h.write(o.prefix ?? "", 345);
  let sum = 0;
  for (const b of h) sum += b;
  h.write((o.badSum ? sum + 1 : sum).toString(8).padStart(6, "0") + "\0 ", 148);
  return h;
}
const rawTar = (es: [string, Buffer][]) =>
  Buffer.concat([
    ...es.flatMap(([name, d]) => [raw({ name, size: d.length }), d, pad(d.length)]),
    END,
  ]);
const pad = (n: number) => Buffer.alloc((512 - (n % 512)) % 512);
const END = Buffer.alloc(1024);
const ID = "abcdefghijklmnop".replace(/[^a-z2-7]/g, "a"); // 16 Zeichen im Base32-Alphabet

function manifestFor(files: Buffer[]): Manifest {
  return {
    format: "hysocial-archive",
    version: 1,
    exportedAt: "2026-01-01T00:00:00.000Z",
    appVersion: "0.4.0",
    notes: [],
    media: files.map((d, i) => {
      const pid = ID.slice(0, 15) + "abcdefg"[i % 7];
      return {
        publicId: pid,
        type: "image",
        title: "Büro-Foto 日本",
        description: "",
        visibility: "public",
        publishedAt: "2026-01-01T00:00:00.000Z",
        season: null,
        episode: null,
        explicit: false,
        tags: ["a"],
        file: {
          path: `media/${pid}/original.jpg`,
          size: d.length,
          sha256: sha(d),
          mime: "image/jpeg",
        },
      };
    }),
    skipped: [],
    collections: [],
    settings: null,
  };
}

async function build(datas: Buffer[], mutate?: (m: Manifest) => void) {
  const m = manifestFor(datas);
  mutate?.(m);
  return tarOf([
    manifestEntry(m),
    ...datas.map((d, i) => file(m.media[i]!.file.path, d)),
  ] as TarFile[]);
}
const code = async (p: Promise<unknown>) => (await p.catch((e: unknown) => e)) as ArchiveError;
const drain = async (b: Buffer, l = LIMITS) => {
  for await (const it of readArchive(stream(b), l)) if (it.kind === "file") await collect(it.body);
};

describe("tar Rundlauf", () => {
  it("Größen um die Blockgrenze, leer, Unicode", async () => {
    const sizes = [0, 1, 511, 512, 513, 1 << 20];
    const files = sizes.map((n, i) => file(`d/${i}-ä日本😀.bin`, randomFillSync(Buffer.alloc(n))));
    const out = await readAll(await tarOf(files));
    expect(out.map((o) => o[0])).toEqual(files.map((f) => f.name));
    out.forEach(([, d], i) => expect(d.equals((files[i]!.source as Buffer[])[0]!)).toBe(true));
  });

  it("base-256 ab 8 GiB: 9 GiB Sparse-Strom ohne Puffern", { timeout: 120_000 }, async () => {
    const size = 9 * 1024 ** 3;
    const zeros = Buffer.alloc(8 << 20);
    async function* src() {
      for (let n = 0; n < size; n += zeros.length) yield zeros;
    }
    const lim = { maxEntries: 10, maxEntrySize: size, maxTotalSize: size };
    let got = 0;
    for await (const e of readEntries(writeArchive([{ name: "big", size, source: src() }]), lim)) {
      expect(e.size).toBe(size);
      for await (const c of e.body) got += c.length;
    }
    expect(got).toBe(size);
  });

  it("System-tar kann das Archiv lesen und extrahieren", async () => {
    if (spawnSync("tar", ["--version"]).status !== 0) return;
    const dir = mkdtempSync(join(tmpdir(), "arch-"));
    const data = randomFillSync(Buffer.alloc(1500));
    writeFileSync(
      join(dir, "a.tar"),
      await tarOf([file("x/u.bin", data), file("leer", Buffer.alloc(0))]),
    );
    expect(
      execFileSync("tar", ["-tf", join(dir, "a.tar")])
        .toString()
        .trim()
        .split("\n"),
    ).toEqual(["x/u.bin", "leer"]);
    execFileSync("tar", ["-xf", join(dir, "a.tar"), "-C", dir]);
    expect(readFileSync(join(dir, "x/u.bin")).equals(data)).toBe(true);
  });

  it("liest von System-tar erzeugte ustar-Archive", async () => {
    if (spawnSync("tar", ["--version"]).status !== 0) return;
    const dir = mkdtempSync(join(tmpdir(), "arch-"));
    mkdirSync(join(dir, "src/m"), { recursive: true });
    writeFileSync(join(dir, "src/m/f.txt"), "hallo");
    execFileSync(
      "tar",
      ["--format", "ustar", "-cf", join(dir, "s.tar"), "-C", join(dir, "src"), "m/f.txt"],
      {
        env: { ...process.env, COPYFILE_DISABLE: "1" },
      },
    );
    expect(await readAll(readFileSync(join(dir, "s.tar")))).toEqual([
      ["m/f.txt", Buffer.from("hallo")],
    ]);
  });
});

describe("tar Reader lehnt ab", () => {
  const bad = async (b: Buffer, c?: string) => {
    const e = await code(readAll(b));
    expect(e).toBeInstanceOf(ArchiveError);
    if (c) expect(e.code).toBe(c);
  };
  const one = (o: Parameters<typeof raw>[0]) => Buffer.concat([raw(o), END]);

  it.each([
    "../x",
    "a/../b",
    "media/../../etc",
    "/etc/passwd",
    "a//b",
    "./a",
    "a/",
    "C:/x",
    "a\\b",
    "a\tb",
  ])("Pfad %j", async (name) => bad(one({ name }), "path"));

  it("Nullbyte im Namen", async () => bad(one({ nameBytes: Buffer.from("a\0b") }), "path"));
  it("ungültiges UTF-8", async () => bad(one({ nameBytes: Buffer.from([0xc3, 0x28]) }), "path"));
  it("Name über 100 Bytes (Writer)", async () => {
    expect((await code(tarOf([file("a".repeat(101), Buffer.alloc(0))]))).code).toBe("path");
  });
  it.each([
    ["Symlink", "2"],
    ["Hardlink", "1"],
    ["Verzeichnis", "5"],
    ["Zeichengerät", "3"],
    ["Blockgerät", "4"],
    ["FIFO", "6"],
    ["PAX lokal", "x"],
    ["PAX global", "g"],
    ["GNU Longname", "L"],
    ["GNU Longlink", "K"],
  ])("%s", async (_n, type) => bad(one({ type, link: "/etc/passwd" }), "format"));
  it("Linkname bei Datei, prefix, fremde Magic, falsche Header-Prüfsumme", async () => {
    await bad(one({ link: "x" }), "format");
    await bad(one({ prefix: "../p" }), "format");
    await bad(one({ magic: "ustar  \0" }), "format");
    await bad(one({ badSum: true }), "format");
  });
  it("doppelter Name", async () => {
    const b = Buffer.concat([raw({ name: "a" }), raw({ name: "a" }), END]);
    await bad(b, "path");
  });
  it("abgeschnitten: im Header, im Körper, ohne Endblock", async () => {
    const full = await tarOf([file("a", randomFillSync(Buffer.alloc(2000)))]);
    for (const n of [100, 512 + 700, full.length - 1024, full.length - 1])
      await bad(full.subarray(0, n), "truncated");
  });
  it("Daten nach dem Archivende", async () => {
    await bad(Buffer.concat([await tarOf([]), Buffer.from("x")]), "format");
  });
  it("Limits: Eintrag, Gesamt, Anzahl", async () => {
    const t = await tarOf([file("a", Buffer.alloc(100)), file("b", Buffer.alloc(100))]);
    expect((await code(readAll(t, { ...TAR, maxEntrySize: 99 }))).code).toBe("limit");
    expect((await code(readAll(t, { ...TAR, maxTotalSize: 199 }))).code).toBe("limit");
    expect((await code(readAll(t, { ...TAR, maxEntries: 1 }))).code).toBe("limit");
  });
  it("Writer: Quelle länger/kürzer als Größe", async () => {
    const mk = (size: number) => tarOf([{ name: "a", size, source: [Buffer.alloc(10)] }]);
    expect((await code(mk(9))).code).toBe("format");
    expect((await code(mk(11))).code).toBe("truncated");
  });
});

describe("Archiv", () => {
  const A = randomFillSync(Buffer.alloc(3000));
  const B = Buffer.alloc(0);

  it("Rundlauf mit Manifest, Prüfsumme und README", async () => {
    const m = manifestFor([A, B]);
    const t = await tarOf([
      manifestEntry(m),
      file("README.txt", Buffer.from("Hinweis")),
      file(m.media[0]!.file.path, A),
      file(m.media[1]!.file.path, B),
    ] as TarFile[]);
    const got: Buffer[] = [];
    let seen: Manifest | undefined;
    for await (const it of readArchive(stream(t), LIMITS)) {
      if (it.kind === "manifest") seen = it.manifest;
      else got.push(await collect(it.body));
    }
    expect(seen?.media[0]?.title).toBe("Büro-Foto 日本");
    expect(got[0]!.equals(A) && got[1]!.length === 0).toBe(true);
  });

  it("settings.links: 2 und 5 Einträge gültig, 6 abgelehnt", () => {
    const settings = {
      title: "T",
      description: "",
      language: "de",
      author: null,
      category: null,
      explicit: false,
      coverPublicId: null,
      embedPolicy: "any",
      embedOrigins: [],
    };
    const ok = (n: number) =>
      manifestSchema.safeParse({
        ...manifestFor([]),
        settings: {
          ...settings,
          links: Array.from({ length: n }, (_, i) => ({
            url: `https://a.example/${i}`,
            label: null,
          })),
        },
      }).success;
    expect([ok(2), ok(5), ok(6)]).toEqual([true, true, false]);
  });

  it("ungelesene Dateien werden trotzdem geprüft", async () => {
    const t = await build([A], (m) => (m.media[0]!.file.sha256 = "0".repeat(64)));
    const e = await code(
      (async () => {
        for await (const _ of readArchive(stream(t), LIMITS)) void _;
      })(),
    );
    expect(e.code).toBe("checksum");
  });

  it("manipulierte Prüfsumme und Bytes", async () => {
    expect(
      (await code(drain(await build([A], (m) => (m.media[0]!.file.sha256 = sha(B)))))).code,
    ).toBe("checksum");
    const t = await build([A]);
    t.writeUInt8(
      t.readUInt8(t.indexOf(A.subarray(0, 16)) + 5) ^ 1,
      t.indexOf(A.subarray(0, 16)) + 5,
    );
    expect((await code(drain(t))).code).toBe("checksum");
  });

  it("Größe im Manifest weicht ab", async () => {
    expect((await code(drain(await build([A], (m) => (m.media[0]!.file.size = 5))))).code).toBe(
      "limit",
    );
  });

  it("Größenlimits", async () => {
    const t = await build([A]);
    expect((await code(drain(t, { ...LIMITS, maxFileBytes: 2999 }))).code).toBe("limit");
    expect((await code(drain(t, { ...LIMITS, maxTotalBytes: 2999 }))).code).toBe("limit");
  });

  it("Name nicht im Manifest, doppelt, Zip-Slip im Manifest", async () => {
    const m = manifestFor([A]);
    const other = `media/${"b".repeat(16)}/original.jpg`;
    const man = Buffer.from(JSON.stringify(m));
    const p0 = m.media[0]!.file.path;
    expect(
      (
        await code(
          drain(
            rawTar([
              ["manifest.json", man],
              [other, A],
            ]),
          ),
        )
      ).code,
    ).toBe("path");
    expect(
      (
        await code(
          drain(
            rawTar([
              ["manifest.json", man],
              [p0, A],
              [p0, A],
            ]),
          ),
        )
      ).code,
    ).toBe("path");
    const ev = manifestFor([A]);
    ev.media[0]!.file.path = "../../etc/passwd";
    expect(
      (
        await code(
          drain(
            rawTar([
              ["manifest.json", Buffer.from(JSON.stringify(ev))],
              ["../../etc/passwd", A],
            ]),
          ),
        )
      ).code,
    ).toBe("manifest");
  });

  it("Manifest: nicht erster Eintrag, zu groß, kaputt, falsche Version, Schemafehler", async () => {
    const m = manifestFor([A]);
    expect(
      (
        await code(
          drain(await tarOf([file(m.media[0]!.file.path, A), manifestEntry(m)] as TarFile[])),
        )
      ).code,
    ).toBe("manifest");
    const t = await build([A]);
    expect((await code(drain(t, { ...LIMITS, maxManifestBytes: 100 }))).code).toBe("limit");
    const withManifest = (json: string) => tarOf([file("manifest.json", Buffer.from(json))]);
    expect((await code(drain(await withManifest("{nope")))).code).toBe("manifest");
    expect(
      (await code(drain(await withManifest('{"format":"hysocial-archive","version":2}')))).code,
    ).toBe("version");
    expect(
      (await code(drain(await withManifest('{"format":"hysocial-archive","version":1}')))).code,
    ).toBe("manifest");
    const pw = manifestFor([A]);
    (pw.media[0] as { visibility: string }).visibility = "password";
    expect(
      (
        await code(
          drain(
            rawTar([
              ["manifest.json", Buffer.from(JSON.stringify(pw))],
              [pw.media[0]!.file.path, A],
            ]),
          ),
        )
      ).code,
    ).toBe("manifest");
  });

  it("Dateien fehlen", async () => {
    const m = manifestFor([A]);
    expect((await code(drain(await tarOf([manifestEntry(m)] as TarFile[])))).code).toBe(
      "truncated",
    );
  });

  it("zu viele Einträge", async () => {
    expect((await code(drain(await build([A]), { ...LIMITS, maxEntries: 1 }))).code).toBe("limit");
  });

  it("fremde Felder im Manifest werden verworfen", async () => {
    const m = JSON.parse(JSON.stringify(manifestFor([B])));
    m.media[0].password_hash = "geheim";
    const t = await tarOf([
      file("manifest.json", Buffer.from(JSON.stringify(m))),
      file(m.media[0].file.path, B),
    ]);
    for await (const it of readArchive(stream(t), LIMITS)) {
      if (it.kind === "manifest") expect(JSON.stringify(it.manifest)).not.toContain("geheim");
      else await collect(it.body);
    }
  });
});

describe("Kurzbeiträge im Manifest", () => {
  const note = {
    publicId: ID,
    body: "😀".repeat(200),
    visibility: "public",
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  const parse = (m: unknown) => manifestSchema.safeParse(m);

  it("alte Archive ohne notes: Standard leer; 200 Unicode-Zeichen ok, 201 und leer abgelehnt", () => {
    const old: Partial<Manifest> = manifestFor([]);
    delete old.notes;
    expect(parse(old)).toMatchObject({ success: true, data: { notes: [] } });
    expect(parse({ ...old, notes: [note] }).success).toBe(true);
    expect(parse({ ...old, notes: [{ ...note, body: "😀".repeat(201) }] }).success).toBe(false);
    expect(parse({ ...old, notes: [{ ...note, body: "" }] }).success).toBe(false);
    expect(parse({ ...old, notes: [note, note] }).success).toBe(false);
  });
});

describe("Streaming", () => {
  it("200 MB Zufallsdaten ohne vollständiges Puffern", { timeout: 120_000 }, async () => {
    const size = 200 * 1024 * 1024;
    const chunk = 1 << 20;
    const block = randomFillSync(Buffer.alloc(chunk));
    // Ein Zufallsblock, Zähler im Kopf: jeder Chunk ist verschieden. Pull-Streams, daher ist
    // das Wiederverwenden des Puffers sicher und die Messung zeigt nur den Verbrauch des Pakets.
    const chunkAt = (i: number) => (block.write(String(i).padStart(8, "0")), block);
    const hash = createHash("sha256");
    for (let i = 0; i * chunk < size; i++) hash.update(chunkAt(i));
    const m = manifestFor([Buffer.alloc(0)]);
    const path = m.media[0]!.file.path;
    m.media[0]!.file = { path, size, sha256: hash.digest("hex"), mime: "application/octet-stream" };
    async function* source() {
      for (let i = 0; i * chunk < size; i++) yield chunkAt(i);
    }
    const base = process.memoryUsage();
    let peak = 0;
    let got = 0;
    const out = writeArchive([
      manifestEntry(m),
      { name: path, size, source: source() },
    ] as TarFile[]);
    for await (const it of readArchive(out, { maxFileBytes: size, maxTotalBytes: size })) {
      if (it.kind !== "file") continue;
      for await (const c of it.body) {
        got += c.length;
        const u = process.memoryUsage();
        peak = Math.max(peak, u.heapUsed + u.arrayBuffers - base.heapUsed - base.arrayBuffers);
      }
    }
    expect(got).toBe(size);
    expect(peak).toBeLessThan(16 * 1024 * 1024);
  });
});
