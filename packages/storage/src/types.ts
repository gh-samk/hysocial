import type { Readable } from "node:stream";

/** Inklusive Bytegrenzen wie im HTTP-Range-Header. */
export type ByteRange = { start: number; end: number };

export interface Storage {
  /** size = Gesamtlänge des Streams (S3 braucht sie vorab). Existierende Schlüssel werden nie überschrieben. */
  put(key: string, body: Readable, size: number): Promise<void>;
  /** null, wenn der Schlüssel fehlt. Ungültiger Bereich wirft RangeError. */
  get(key: string, range?: ByteRange): Promise<{ stream: Readable; size: number } | null>;
  stat(key: string): Promise<{ size: number } | null>;
  delete(key: string): Promise<void>;
  /** Nur Adapter mit Direktlink (S3). contentType setzt den Content-Type der Antwort (die Objekte tragen keinen eigenen). */
  presignGet?(key: string, expiresSec: number, contentType?: string): Promise<string>;
}

export const checkRange = (r: ByteRange, size: number) => {
  if (!(
    Number.isInteger(r.start) &&
    Number.isInteger(r.end) &&
    r.start >= 0 &&
    r.start <= r.end &&
    r.end < size
  ))
    throw new RangeError("invalid_range");
};
