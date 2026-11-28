import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createT, type Key, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import type { MediaType } from "../lib/media.ts";
import {
  STATS_DAYS,
  STATS_RANGES,
  fillSeries,
  pageOf,
  peakOf,
  shares,
  type Day,
  type Metric,
  type StatsRange,
} from "../lib/ops.ts";
import { useSlow } from "../lib/useSlow.ts";
import { Icon, Notice, type T } from "./ui.tsx";

type StatType = MediaType | "note";
type Top = { mediaId: string; type?: string; title: string | null; views: number };
type ByType = { type: StatType; views: number; plays: number };
type Data = {
  enabled: boolean;
  total: { views: number; plays: number };
  series: Day[];
  top: Top[];
  byType?: ByType[];
};

type Props = {
  locale: Locale;
  scope: "media" | "instance";
  /** Nur bei scope=media. */
  mediaId?: string;
  /** Bilder haben nur Aufrufe, keine Wiedergaben (scope=media). */
  type?: MediaType;
  /** scope=instance: eingeschaltete Inhaltsarten; abgeschaltete fehlen im Filter und in der Liste. */
  enabledTypes?: StatType[];
};

/** Filter und Liste "Nach Medienart": Symbol und Name je Art (Texte wie in den Filterleisten). */
const TYPES: [StatType, Parameters<typeof Icon>[0]["name"], Key][] = [
  ["image", "image", "mosaic.chipImages"],
  ["reel", "reel", "mosaic.chipReels"],
  ["video", "video", "mosaic.chipVideos"],
  ["podcast", "podcast", "mosaic.chipPodcasts"],
  ["note", "note", "mosaic.chipNotes"],
];
/** Arten ohne Wiedergaben: nur Aufrufe zählen. */
const NO_PLAYS = new Set<string>(["image", "note"]);

const dayDate = (day: string) => new Date(`${day}T00:00:00Z`); // Tage sind UTC

function Chart({
  t,
  fmt,
  title,
  metric,
  rows,
  days,
}: {
  t: T;
  fmt: Fmt;
  title: Key;
  metric: Metric;
  rows: Day[];
  days: number;
}) {
  const values = rows.map((r) => r[metric]);
  const share = shares(values);
  const total = values.reduce((a, b) => a + b, 0);
  const peak = peakOf(rows, metric);
  const label = t(title);
  const summary = peak
    ? t("stats.chartSummaryRange", {
        label,
        total: fmt.n(total),
        n: days,
        day: fmt.long(peak.day),
        max: fmt.n(peak.value),
      })
    : t("stats.chartSummaryRangeZero", { label, n: days });
  return (
    <section className="panel s6" aria-labelledby={`c-${metric}`}>
      <div className="panel-head">
        <h2 id={`c-${metric}`}>{label}</h2>
        <span className="muted xs num">
          {t("stats.total")} {fmt.n(total)}
        </span>
      </div>
      <div
        className="bars"
        role="img"
        aria-label={summary}
        style={{ "--n": rows.length } as CSSProperties}
      >
        {rows.map((r, i) => (
          <span
            key={r.day}
            className="bar"
            data-on={values[i]! > 0 || undefined}
            title={`${fmt.long(r.day)}: ${fmt.n(values[i]!)}`}
            style={{ "--share": share[i] } as CSSProperties}
          />
        ))}
      </div>
      <div className="bar-axis" aria-hidden="true">
        <span>{t("stats.axisStart", { n: days })}</span>
        <span>{t("stats.axisEnd")}</span>
      </div>
    </section>
  );
}

type Fmt = { n: (v: number) => string; long: (d: string) => string };

export default function StatsPanel({ locale, scope, mediaId, type, enabledTypes }: Props) {
  const t: T = createT(locale);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [data, setData] = useState<Data | null>(null);
  const [range, setRange] = useState<StatsRange>(STATS_DAYS);
  const [filter, setFilter] = useState<"all" | StatType>("all");
  const [page, setPage] = useState(1);
  const slow = useSlow(state === "loading");
  const seq = useRef(0);
  const instance = scope === "instance";
  const days = instance ? range : STATS_DAYS;
  const shown = TYPES.filter(([ty]) => !enabledTypes || enabledTypes.includes(ty));

  const load = useCallback(async () => {
    const n = ++seq.current;
    setState("loading");
    const q = new URLSearchParams({
      days: String(days),
      ...(mediaId ? { mediaId } : {}),
      ...(instance && filter !== "all" ? { type: filter } : {}),
    });
    const r = await post<Data>(`/api/stats?${q}`, undefined, undefined, "GET");
    if (n !== seq.current) return; // eine neuere Auswahl ist schon unterwegs
    if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
    if (r.status !== 200 || !Array.isArray(r.data.series)) return setState("error");
    setData(r.data);
    setState("ready");
  }, [mediaId, locale, days, filter, instance]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => setPage(1), [range, filter]);

  const fmt = useMemo<Fmt & { short: (d: string) => string }>(() => {
    const n = new Intl.NumberFormat(locale);
    const long = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
    const short = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
    return {
      n: (v: number) => n.format(v),
      long: (d: string) => long.format(dayDate(d)),
      short: (d: string) => short.format(dayDate(d)),
    };
  }, [locale]);

  const rows = useMemo(() => fillSeries(data?.series ?? [], days), [data, days]);
  const table = pageOf([...rows].reverse(), page); // neueste zuerst
  const topShare = useMemo(() => shares((data?.top ?? []).map((x) => x.views)), [data]);
  const empty = !data || (data.total.views === 0 && data.total.plays === 0);
  const typeName = (ty: string) => t(TYPES.find(([k]) => k === ty)?.[2] ?? "media.colType");
  const noPlays = instance
    ? filter !== "all" && NO_PLAYS.has(filter)
    : type !== undefined && NO_PLAYS.has(type);
  const byType = (data?.byType ?? []).filter((b) => shown.some(([ty]) => ty === b.type));
  const maxViews = Math.max(1, ...byType.map((b) => b.views));

  return (
    <section aria-busy={state === "loading" || undefined} className="stats">
      {instance && (
        <div className="stat-toolbar">
          <div className="segment" role="group" aria-label={t("stats.range")}>
            {STATS_RANGES.map((n) => (
              <button key={n} type="button" aria-pressed={range === n} onClick={() => setRange(n)}>
                {t("stats.rangeDays", { n })}
              </button>
            ))}
          </div>
          <div className="segment filter all" role="group" aria-label={t("stats.typeFilter")}>
            <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              <Icon name="grid" size={16} />
              <span className="lbl">{t("media.filterAll")}</span>
            </button>
            {shown.map(([ty, icon, key]) => (
              <button
                key={ty}
                type="button"
                aria-pressed={filter === ty}
                onClick={() => setFilter(ty)}
              >
                <Icon name={icon} size={16} />
                <span className="lbl">{t(key)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {state === "loading" && slow && <p role="status">{t("stats.loading")}</p>}
      {state === "loading" && !data && <div className="stats-reserve" />}
      {state === "error" && (
        <Notice kind="danger">
          <p>{t("stats.loadError")}</p>
          <button type="button" className="btn btn-secondary" onClick={() => void load()}>
            {t("app.retry")}
          </button>
        </Notice>
      )}

      {data && (
        <div className="stack4">
          {!data.enabled && (
            <Notice kind="info">
              <p>{t(empty ? "stats.disabledEmpty" : "stats.disabledNote")}</p>
              <a
                className="text-link"
                href={`/admin/settings?tab=content&lang=${locale}#stats-switch`}
              >
                {t("stats.disabledLink")}
              </a>
            </Notice>
          )}
          {empty && data.enabled && (
            <div className="chart-empty">
              <h3 className="grp-t">{t("stats.emptyTitle")}</h3>
              <p>{t("stats.emptyBody")}</p>
            </div>
          )}
          {!empty && (
            <div className="grid12">
              <Chart
                t={t}
                fmt={fmt}
                title="stats.viewsUnique"
                metric="views"
                rows={rows}
                days={days}
              />
              {noPlays ? (
                <section className="panel s6" aria-labelledby="c-plays">
                  <div className="panel-head">
                    <h2 id="c-plays">{t("stats.playsUnique")}</h2>
                  </div>
                  <div className="chart-empty">
                    <Icon name="play" size={24} />
                    <p>
                      {t("stats.noPlays", {
                        type: typeName(instance ? filter : (type ?? "image")),
                      })}
                    </p>
                  </div>
                </section>
              ) : (
                <Chart
                  t={t}
                  fmt={fmt}
                  title="stats.playsUnique"
                  metric="plays"
                  rows={rows}
                  days={days}
                />
              )}

              {instance && (
                <>
                  <section className="panel s7" aria-labelledby="h-top">
                    <div className="panel-head">
                      <h2 id="h-top">{t("stats.topRange", { n: days })}</h2>
                    </div>
                    {data.top.length === 0 && <p className="help">{t("stats.topEmpty")}</p>}
                    <ol className="tylist" aria-label={t("stats.topLabel")}>
                      {data.top.map((x, i) => {
                        const title = x.title || t("media.untitled");
                        return (
                          <li key={x.mediaId} className="toprow">
                            <a
                              className="text-link"
                              href={
                                x.type === "note" ? "/admin/notes" : `/admin/media/${x.mediaId}`
                              }
                              aria-label={t("stats.topEntry", { title, count: fmt.n(x.views) })}
                            >
                              {title}
                            </a>
                            <b className="num">{fmt.n(x.views)}</b>
                            <div className="meter" aria-hidden="true">
                              <span style={{ width: `${topShare[i]! * 100}%` }} />
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                  <section className="panel s5" aria-labelledby="h-bytype">
                    <div className="panel-head">
                      <h2 id="h-bytype">{t("stats.byTypeTitle")}</h2>
                    </div>
                    <div className="tyhead" aria-hidden="true">
                      <span />
                      <span>{t("stats.colViews")}</span>
                      <span>{t("stats.colPlays")}</span>
                    </div>
                    <ul className="tylist">
                      {byType.map((b) => {
                        const icon = TYPES.find(([k]) => k === b.type)![1];
                        const plays = NO_PLAYS.has(b.type) ? null : fmt.n(b.plays);
                        return (
                          <li key={b.type}>
                            <button
                              type="button"
                              className="tyrow"
                              data-type={b.type}
                              aria-pressed={filter === b.type}
                              aria-label={t("stats.rowLabel", {
                                type: typeName(b.type),
                                views: fmt.n(b.views),
                                plays: plays ?? t("stats.none"),
                              })}
                              onClick={() => setFilter(filter === b.type ? "all" : b.type)}
                            >
                              <span className="tyn">
                                <Icon name={icon} size={16} />
                                {typeName(b.type)}
                              </span>{" "}
                              <span className="tyv num" style={{ gridArea: "v" }}>
                                {fmt.n(b.views)}
                              </span>{" "}
                              <span className="tyv num" style={{ gridArea: "p" }}>
                                {plays ?? "–"}
                              </span>
                              <span className="meter" aria-hidden="true">
                                <span style={{ width: `${(b.views / maxViews) * 100}%` }} />
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                </>
              )}
            </div>
          )}

          {!empty && (
            <details className="stat-details">
              <summary>
                <Icon name="table" size={18} />
                <span>{t("stats.tableToggle")}</span>
                <Icon name="chevronDown" size={18} />
              </summary>
              <div className="stat-body">
                <div className="stat-scroll">
                  <table>
                    <caption>{t("stats.tableCaption")}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{t("stats.colDay")}</th>
                        <th scope="col">{t("stats.colViews")}</th>
                        {!noPlays && <th scope="col">{t("stats.colPlays")}</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {table.rows.map((r) => (
                        <tr key={r.day}>
                          <th scope="row">{fmt.long(r.day)}</th>
                          <td className="num">{fmt.n(r.views)}</td>
                          {!noPlays && <td className="num">{fmt.n(r.plays)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="stat-pager" role="navigation" aria-label={t("stats.pagination")}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={table.page === 1}
                    onClick={() => setPage(table.page - 1)}
                  >
                    <Icon name="chevronLeft" size={16} />
                    {t("stats.pagePrev")}
                  </button>
                  <span className="muted xs num" role="status" aria-live="polite">
                    {t("stats.pageOf", { page: table.page, pages: table.pages })}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={table.page === table.pages}
                    onClick={() => setPage(table.page + 1)}
                  >
                    {t("stats.pageNext")}
                    <Icon name="chevronRight" size={16} />
                  </button>
                </div>
              </div>
            </details>
          )}

          {instance && (
            <section className="panel" aria-labelledby="h-note">
              <h2 className="panel-h" id="h-note">
                {t("stats.noteTitle")}
              </h2>
              <p className="help">{t("stats.uniqueNote")}</p>
              <p className="help">{t("stats.notCounted")}</p>
              <p className="help">{t("stats.retention")}</p>
            </section>
          )}
        </div>
      )}
    </section>
  );
}
