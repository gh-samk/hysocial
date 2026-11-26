import { lt } from "drizzle-orm";
import type { Db } from "./index.ts";
import { noteStatDaily, statDaily } from "./schema.ts";

export const STATS_RETENTION_DAYS = 730;

/** UTC-Tag als YYYY-MM-DD (Schlüssel der Zähler; keine Ortszeit, kein Zeitpunkt). */
export const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/** Älteste noch aufbewahrte Tagesmarke; alles davor wird gelöscht. */
export const retentionCutoff = (now: Date) =>
  dayKey(new Date(now.getTime() - STATS_RETENTION_DAYS * 86_400_000));

/** Löscht Zähler außerhalb der Aufbewahrung; liefert die Zahl gelöschter Zeilen. */
export const purgeStats = (db: Pick<Db, "delete">, now = new Date()) =>
  db
    .delete(statDaily)
    .where(lt(statDaily.day, retentionCutoff(now)))
    .run().changes +
  db
    .delete(noteStatDaily)
    .where(lt(noteStatDaily.day, retentionCutoff(now)))
    .run().changes;
