import { useCallback, useEffect, useId, useMemo, useState, type CSSProperties } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import type { MediaType } from "../lib/media.ts";
import {
  fillSeries,
  peakOf,
  shares,
  STATS_DAYS,
  sumSeries,
  type Day,
  type Metric,
} from "../lib/ops.ts";
import { useSlow } from "../lib/useSlow.ts";
import { Notice, type T } from "./ui.tsx";

type Top = { mediaId: string; title: string | null; views: number };
type Data = {
  enabled: boolean;
  total: { views: number; plays: number };
  series: Day[];
  top: Top[];
};

type Props = {
  locale: Locale;
  scope: "media" | "instance";
  /** Nur bei scope=media. */
  mediaId?: string;
  /** Bilder haben nur Aufrufe, keine Wiedergaben. */
  type?: MediaType;
};

const dayDate = (day: string) => new Date(`${day}T00:00:00Z`); // Tage sind UTC

export default function StatsPanel({ locale, scope, mediaId, type }: Props) {
  const t: T = createT(locale);
  const titleId = useId();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [data, setData] = useState<Data | null>(null);
  const slow = useSlow(state === "loading");

  const load = useCallback(async () => {
    setState("loading");
    const q = new URLSearchParams({ days: String(STATS_DAYS), ...(mediaId ? { mediaId } : {}) });
    const r = await post<Data>(`/api/stats?${q}`, undefined, undefined, "GET");
    if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
    if (r.status !== 200 || !Array.isArray(r.data.series)) return setState("error");
    setData(r.data);
    setState("ready");
  }, [mediaId, locale]);

  useEffect(() => {
    void load();
  }, [load]);

  const fmt = useMemo(() => {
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

  const rows = useMemo(() => fillSeries(data?.series ?? []), [data]);
  const last30 = useMemo(() => sumSeries(rows), [rows]);
  const topShare = useMemo(() => shares((data?.top ?? []).map((x) => x.views)), [data]);
  const withPlays = scope === "instance" || type !== "image";
  const metrics: Metric[] = withPlays ? ["views", "plays"] : ["views"];
  const empty = !data || (data.total.views === 0 && data.total.plays === 0);

  return (
    <section
      aria-labelledby={titleId}
      className="stats"
      aria-busy={state === "loading" || undefined}
    >
      <h2 id={titleId}>{t("stats.title")}</h2>
      <p className="help">{t("stats.intro")}</p>
      <p className="help">{t("stats.retention")}</p>
      <p className="help">{t("stats.notCounted")}</p>

      {state === "loading" && slow && <p role="status">{t("stats.loading")}</p>}
      {state === "loading" && <div className="stats-reserve" />}
      {state === "error" && (
        <Notice kind="danger">
          <p>{t("stats.loadError")}</p>
          <button type="button" className="btn btn-secondary" onClick={() => void load()}>
            {t("app.retry")}
          </button>
        </Notice>
      )}

      {state === "ready" && data && (
        <>
          {!data.enabled && (
            <Notice kind="info">
              <p>{t(empty ? "stats.disabledEmpty" : "stats.disabledNote")}</p>
              <a className="text-link" href={`/admin/settings?lang=${locale}#stats-switch`}>
                {t("stats.disabledLink")}
              </a>
            </Notice>
          )}
          {empty && data.enabled && (
            <>
              <h3>{t("stats.emptyTitle")}</h3>
              <p>{t("stats.emptyBody")}</p>
            </>
          )}
          {!empty && (
            <>
              <div className="stat-cols">
                {(
                  [
                    ["stats.total", data.total],
                    ["stats.last30", last30],
                  ] as const
                ).map(([label, v]) => (
                  <div key={label}>
                    <p className="stat-col-title">{t(label)}</p>
                    <dl className="stat-list">
                      {metrics.map((m) => (
                        <div key={m}>
                          <dt>{t(m === "views" ? "stats.views" : "stats.plays")}</dt>
                          <dd>{fmt.n(v[m])}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>

              {metrics.map((m) => {
                const values = rows.map((r) => r[m]);
                const share = shares(values);
                const peak = peakOf(rows, m);
                const label = t(m === "views" ? "stats.views" : "stats.plays");
                return (
                  <div key={m} className="stat-chart">
                    <h3>{t(m === "views" ? "stats.chartViews" : "stats.chartPlays")}</h3>
                    <div className="bars" aria-hidden="true">
                      {rows.map((r, i) => (
                        <span
                          key={r.day}
                          className="bar"
                          data-on={values[i]! > 0 || undefined}
                          style={{ "--share": share[i] } as CSSProperties}
                        />
                      ))}
                    </div>
                    <div className="bar-axis" aria-hidden="true">
                      <span>{fmt.short(rows[0]!.day)}</span>
                      <span>{fmt.short(rows[Math.floor(rows.length / 2)]!.day)}</span>
                      <span>{fmt.short(rows[rows.length - 1]!.day)}</span>
                    </div>
                    <p className="stat-summary">
                      {peak
                        ? t("stats.chartSummary", {
                            label,
                            total: fmt.n(last30[m]),
                            day: fmt.long(peak.day),
                            max: fmt.n(peak.value),
                          })
                        : t("stats.chartSummaryZero", { label })}
                    </p>
                  </div>
                );
              })}

              <details className="stat-details">
                <summary>{t("stats.tableToggle")}</summary>
                <table>
                  <caption>{t("stats.tableCaption")}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t("stats.colDay")}</th>
                      <th scope="col">{t("stats.colViews")}</th>
                      {withPlays && <th scope="col">{t("stats.colPlays")}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {[...rows].reverse().map((r) => (
                      <tr key={r.day}>
                        <th scope="row">{fmt.long(r.day)}</th>
                        <td className="num">{fmt.n(r.views)}</td>
                        {withPlays && <td className="num">{fmt.n(r.plays)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>

              {scope === "instance" && data.top.length > 0 && (
                <>
                  <h3>{t("stats.topTitle")}</h3>
                  <ol className="stat-top" aria-label={t("stats.topLabel")}>
                    {data.top.map((x, i) => {
                      const title = x.title || t("media.untitled");
                      return (
                        <li key={x.mediaId}>
                          <div className="stat-top-row">
                            <a
                              className="text-link"
                              href={`/admin/media/${x.mediaId}?lang=${locale}`}
                              aria-label={t("stats.topEntry", { title, count: fmt.n(x.views) })}
                            >
                              {title}
                            </a>
                            <span className="num">
                              {fmt.n(x.views)}
                              <span className="visually-hidden"> {t("stats.colViews")}</span>
                            </span>
                          </div>
                          <div className="meter" aria-hidden="true">
                            <span style={{ width: `${topShare[i]! * 100}%` }} />
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
