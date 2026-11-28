import type { Variant } from "@hysocial/storage";
import type { media } from "@hysocial/db";

export type OutFile = {
  variant: Variant;
  path: string;
  ext: string;
  mime: string;
  width?: number;
  height?: number;
};
/** Ergebnis eines Prozessors: Dateien liegen im Arbeitsverzeichnis; ablegen und Zeilen schreiben macht run.ts. */
export type Processed = {
  width: number | null;
  height: number | null;
  durationMs: number | null;
  original: { ext: string; mime: string };
  files: OutFile[];
  /** Vom Inhalt abgeleiteter Typ (Video: Hochformat = Reel); ersetzt den vom Client angegebenen. */
  type?: "reel" | "video";
};
/** work = leeres Arbeitsverzeichnis des Jobs, input = Originaldatei. */
export type Processor = (
  m: Pick<typeof media.$inferSelect, "id" | "type">,
  input: string,
  work: string,
  signal: AbortSignal,
) => Promise<Processed>;
