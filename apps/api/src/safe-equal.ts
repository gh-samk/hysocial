import { createHash, timingSafeEqual } from "node:crypto";

/** Konstante Zeit, auch bei unterschiedlicher Länge (Vergleich über SHA-256). */
export function safeEqual(a: string, b: string): boolean {
  const h = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(a), h(b));
}
