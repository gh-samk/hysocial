import { useCallback, useEffect, useState } from "react";
import { post } from "../lib/client.ts";
import { formatBytes, formatDateTime } from "../lib/format.ts";
import { backupRows, backupRunFailure, isStale, type BackupItem } from "../lib/ops.ts";
import { useSlow } from "../lib/useSlow.ts";
import { Button, Notice, Say, type T } from "./ui.tsx";

type Status = { keep: number; items: BackupItem[] };

export default function BackupList({ t, locale, csrf }: { t: T; locale: string; csrf: string }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [data, setData] = useState<Status>({ keep: 0, items: [] });
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState<"done" | "error" | "busy" | null>(null);
  const slow = useSlow(state === "loading");

  const load = useCallback(async () => {
    const r = await post<Status>("/api/backup/status", undefined, undefined, "GET");
    if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
    if (r.status !== 200 || !Array.isArray(r.data.items)) return setState("error");
    setData({ keep: r.data.keep, items: r.data.items });
    setState("ready");
  }, [locale]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run() {
    setRunning(true);
    setNote(null);
    const r = await post("/api/backup/run", undefined, csrf);
    setRunning(false);
    if (r.status === 200) {
      setNote("done");
      return void load();
    }
    if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
    setNote(backupRunFailure(r) === "backup.runBusy" ? "busy" : "error");
  }

  const rows = backupRows(data.items);
  const canRun = state === "ready" && data.keep > 0;

  return (
    <section
      id="backup"
      aria-labelledby="backup-title"
      className="data-section"
      aria-busy={state === "loading" || undefined}
    >
      <h2 id="backup-title">{t("backup.title")}</h2>
      {state === "ready" && (
        <p>{data.keep > 0 ? t("backup.intro", { keep: data.keep }) : t("backup.off")}</p>
      )}
      <p className="help">{t("backup.scopeNote")}</p>
      <p className="help">{t("backup.sameDiskNote")}</p>
      <p className="help">{t("backup.confidentialNote")}</p>

      {state === "loading" && slow && <p role="status">{t("backup.loading")}</p>}
      {state === "error" && (
        <Notice kind="danger">
          <p>{t("backup.loadError")}</p>
          <button type="button" className="btn btn-secondary" onClick={() => void load()}>
            {t("app.retry")}
          </button>
        </Notice>
      )}
      {state === "ready" && isStale(data.items) && (
        <div role="status">
          <Notice kind="warning">{t("backup.stale")}</Notice>
        </div>
      )}
      {state === "ready" &&
        (rows.length === 0 ? (
          <>
            <h3>{t("backup.emptyTitle")}</h3>
            <p>{t("backup.emptyBody")}</p>
          </>
        ) : (
          <>
            <table className="backup-table">
              <caption className="visually-hidden">{t("backup.listLabel")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("backup.colDate")}</th>
                  <th scope="col">{t("backup.colSize")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => (
                  <tr key={b.createdAt}>
                    <th scope="row">{formatDateTime(b.createdAt, locale)}</th>
                    <td className="num">{formatBytes(b.sizeBytes, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="backup-cards" role="list" aria-label={t("backup.listLabel")}>
              {rows.map((b) => (
                <li key={b.createdAt} role="listitem">
                  <span>{formatDateTime(b.createdAt, locale)}</span>
                  <span className="help num">{formatBytes(b.sizeBytes, locale)}</span>
                </li>
              ))}
            </ul>
          </>
        ))}

      {note === "done" && <Say kind="success">{t("backup.runDone")}</Say>}
      {note === "busy" && <Notice kind="danger">{t("backup.runBusy")}</Notice>}
      {note === "error" && <Notice kind="danger">{t("backup.runError")}</Notice>}
      {canRun && (
        <div className="data-actions">
          <Button
            type="button"
            kind="secondary"
            busy={running}
            busyLabel={t("backup.running")}
            onClick={run}
          >
            {t("backup.runNow")}
          </Button>
        </div>
      )}
    </section>
  );
}
