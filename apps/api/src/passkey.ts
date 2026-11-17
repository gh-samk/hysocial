import { randomBytes } from "node:crypto";
import type { Env } from "@hysocial/config";

export type RpConfig = { rpID: string; rpName: string; origin: string };
export const rpConfig = (env: Pick<Env, "APP_URL">): RpConfig => {
  const u = new URL(env.APP_URL);
  return { rpID: u.hostname, rpName: "HySocial", origin: u.origin };
};

export type Pending = {
  kind: "register" | "login";
  challenge: string;
  ownerId?: string;
  name?: string;
  email?: string;
};

const TTL_MS = 5 * 60_000;
const MAX = 1000;

/**
 * Offene WebAuthn-Challenges im Arbeitsspeicher, einmal verwendbar, 5 Minuten gültig. Die ID reist im
 * JSON-Body, nicht als Cookie (keine Besucher-Cookies).
 * shortcut: nur ein Prozess; bei mehreren API-Prozessen in eine Tabelle verlagern.
 */
export function createChallengeStore() {
  const map = new Map<string, Pending & { expires: number }>();
  return {
    put(entry: Pending): string {
      const now = Date.now();
      for (const [k, v] of map) if (v.expires <= now) map.delete(k);
      if (map.size >= MAX) map.delete(map.keys().next().value!);
      const id = randomBytes(24).toString("base64url");
      map.set(id, { ...entry, expires: now + TTL_MS });
      return id;
    },
    take(id: string, kind: Pending["kind"]): Pending | undefined {
      const v = map.get(id);
      map.delete(id);
      return v && v.kind === kind && v.expires > Date.now() ? v : undefined;
    },
  };
}
export type ChallengeStore = ReturnType<typeof createChallengeStore>;
