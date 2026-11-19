import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { z } from "zod";
import {
  ARCHIVE_FORMAT,
  ARCHIVE_VERSION,
  MANIFEST_NAME,
  MAX_MANIFEST_BYTES,
  README_NAME,
  manifestSchema,
  entryPathOk,
  type Manifest,
  type ManifestMedia,
} from "./manifest.ts";
import { ArchiveError, readEntries } from "./tar.ts";

export interface ArchiveLimits {
  maxFileBytes: number;
  maxTotalBytes: number;
  maxEntries?: number;
  maxManifestBytes?: number;
}

export type ArchiveItem =
  | { kind: "manifest"; manifest: Manifest }
  | {
      kind: "file";
      media: ManifestMedia;
      /** Wirft am Ende, wenn die SHA-256 nicht zum Manifest passt. Muss ganz gelesen werden. */
      body: AsyncIterable<Buffer>;
    };

const README_MAX = 64 * 1024;
const versionProbe = z.object({ format: z.literal(ARCHIVE_FORMAT), version: z.number() });

/**
 * Liest ein Export-Archiv: erst das Manifest (validiert), dann jede Datei einzeln.
 * Alles andere (Namen, Größen, Prüfsummen, Vollständigkeit) führt zum Abbruch mit ArchiveError.
 */
export async function* readArchive(
  input: AsyncIterable<Uint8Array>,
  limits: ArchiveLimits,
): AsyncGenerator<ArchiveItem> {
  const maxManifest = limits.maxManifestBytes ?? MAX_MANIFEST_BYTES;
  const entries = readEntries(input, {
    maxEntries: limits.maxEntries ?? 100_000,
    maxEntrySize: Math.max(limits.maxFileBytes, maxManifest),
    maxTotalSize: limits.maxTotalBytes + maxManifest + README_MAX,
  });
  try {
    const first = await entries.next();
    if (first.done || first.value.name !== MANIFEST_NAME)
      throw new ArchiveError("manifest", "manifest.json muss der erste Eintrag sein");
    if (first.value.size > maxManifest) throw new ArchiveError("limit", "Manifest zu groß");
    const parts: Buffer[] = [];
    for await (const c of first.value.body) parts.push(c);
    const manifest = parseManifest(Buffer.concat(parts));
    let sum = 0;
    for (const m of manifest.media) {
      if (!entryPathOk(m.file.path)) throw new ArchiveError("path", "Pfad nicht erlaubt");
      if (m.file.size > limits.maxFileBytes) throw new ArchiveError("limit", "Datei zu groß");
      sum += m.file.size;
    }
    if (sum > limits.maxTotalBytes) throw new ArchiveError("limit", "Archiv zu groß");
    yield { kind: "manifest", manifest };

    const byPath = new Map(manifest.media.map((m) => [m.file.path, m]));
    const seen = new Set<string>();
    for await (const e of entries) {
      if (e.name === README_NAME) {
        if (e.size > README_MAX) throw new ArchiveError("limit", "README zu groß");
        continue; // Reader überspringt den Rest
      }
      const media = byPath.get(e.name);
      if (!media) throw new ArchiveError("path", "Eintrag steht nicht im Manifest");
      if (e.size !== media.file.size)
        throw new ArchiveError("limit", "Größe weicht vom Manifest ab");
      seen.add(e.name);
      const st = { v: "new" as "new" | "started" | "done" };
      const body = (async function* () {
        st.v = "started";
        const hash = createHash("sha256");
        for await (const c of e.body) {
          hash.update(c);
          yield c;
        }
        if (hash.digest("hex") !== media.file.sha256)
          throw new ArchiveError("checksum", "SHA-256 weicht vom Manifest ab");
        st.v = "done";
      })();
      yield { kind: "file", media, body };
      if (st.v === "new") for await (const _ of body) void _; // ungelesen: trotzdem prüfen
      if (st.v !== "done") throw new ArchiveError("format", "Datei nicht vollständig gelesen");
    }
    if (seen.size !== byPath.size) throw new ArchiveError("truncated", "Dateien fehlen im Archiv");
  } finally {
    await entries.return(undefined);
  }
}

function parseManifest(data: Buffer): Manifest {
  let json: unknown;
  try {
    json = JSON.parse(data.toString("utf8"));
  } catch {
    throw new ArchiveError("manifest", "Manifest ist kein gültiges JSON");
  }
  const probe = versionProbe.safeParse(json);
  if (!probe.success) throw new ArchiveError("manifest", "Kein HySocial-Archiv");
  if (probe.data.version !== ARCHIVE_VERSION)
    throw new ArchiveError("version", `Archivversion ${probe.data.version} nicht unterstützt`);
  const parsed = manifestSchema.safeParse(json);
  if (!parsed.success) throw new ArchiveError("manifest", z.prettifyError(parsed.error));
  return parsed.data;
}
