import { useCallback, useEffect, useState } from "react";
import { post } from "../lib/client.ts";
import { formatBytes, formatDateTime } from "../lib/format.ts";
import { classify, messageFor } from "../lib/outcome.ts";
import {
  backupReasonKey,
  backupRows,
  backupRunFailure,
  isStale,
  reauthHeaders,
  type BackupRow,
  type BackupTargetView,
  type ReauthAction,
} from "../lib/ops.ts";
import { useSlow } from "../lib/useSlow.ts";
import BackupTarget from "./BackupTarget.tsx";
import ConfirmDialog from "./ConfirmDialog.tsx";
import { Button, Icon, IconBtn, Notice, Pill, Spinner, type T } from "./ui.tsx";

type Listing = {
  keep: number;
  target: BackupTargetView["target"];
  items: BackupRow[];
  s3Error: string | null;
};

type Props = {
  t: T;
  locale: string;
  csrf: string;
  guard: (p: ReauthAction) => void;
};

const toLogin = () => location.assign(`/login?status=expired`);
const urlOf = (b: BackupRow) => `/api/backups/${b.location}/${encodeURIComponent(b.id)}`;

function Place({ t, location }: { t: T; location: BackupRow["location"] }) {
  return (
    <Pill icon={location === "s3" ? "cloud" : "server"}>
      {t(location === "s3" ? "backupLoc.placeS3" : "backupLoc.placeServer")}
    </Pill>
  );
}

function Actions({
  t,
  b,
  busy,
  onDownload,
  onDelete,
}: {
  t: T;
  b: BackupRow;
  busy: boolean;
  onDownload: (b: BackupRow) => void;
  onDelete: (b: BackupRow) => void;
}) {
  return (
    <div className="rowacts">
      <IconBtn
        icon="download"
        label={t("backupLoc.download")}
        aria-busy={busy || undefined}
        onClick={() => !busy && onDownload(b)}
      />
      <IconBtn icon="trash" danger label={t("backupLoc.delete")} onClick={() => onDelete(b)} />
    </div>
  );
}

/** Speicherort, Liste aller Sicherungen (Server und S3), "Jetzt sichern", Download (mit Passwort) und Löschen. */
export default function BackupList({ t, locale, csrf, guard }: Props) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [data, setData] = useState<Listing | null>(null);
  const [target, setTarget] = useState<BackupTargetView | null>(null);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState<{ kind: "success" | "danger"; text: string } | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [ask, setAsk] = useState<BackupRow | null>(null);
  const slow = useSlow(state === "loading");

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      post<Listing>("/api/backups", undefined, undefined, "GET"),
      post<BackupTargetView>("/api/settings/backup", undefined, undefined, "GET"),
    ]);
    if (a.status === 401 || b.status === 401) return toLogin();
    if (a.status !== 200 || !Array.isArray(a.data.items) || b.status !== 200)
      return setState("error");
    setData(a.data);
    setTarget((old) => old ?? b.data);
    setState("ready");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run() {
    setRunning(true);
    setNote(null);
    const r = await post<{ location?: BackupRow["location"] }>("/api/backup/run", undefined, csrf);
    setRunning(false);
    if (r.status === 401) return toLogin();
    if (r.status === 200) {
      setNote({
        kind: "success",
        text: t("backupLoc.runDoneAt", {
          place: t(r.data.location === "s3" ? "backupLoc.placeS3" : "backupLoc.placeServer"),
        }),
      });
      return void load();
    }
    setNote({ kind: "danger", text: t(backupRunFailure(r)) });
  }

  /** Download per fetch und Blob (die API verlangt das Passwort im Header, ein Link ginge nicht). */
  function download(b: BackupRow) {
    setNote(null);
    setDownloading(b.id + b.location);
    let file: { blob: Blob; name: string } | null = null;
    guard({
      title: t("backupLoc.downloadReauthTitle"),
      body: t("backupLoc.downloadReauthBody"),
      cancel: () => setDownloading(null),
      action: async (pw) => {
        try {
          const res = await fetch(`${urlOf(b)}/download`, {
            credentials: "same-origin",
            headers: reauthHeaders(pw),
          });
          if (!res.ok) return { status: res.status, data: await res.json().catch(() => ({})) };
          const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1];
          file = { blob: await res.blob(), name: name ?? `hysocial-backup-${b.id}` };
          return { status: 200, data: {} };
        } catch {
          return { status: 0, data: {} };
        }
      },
      done: (r) => {
        setDownloading(null);
        if (r.status === 401) return toLogin();
        if (r.status === 200 && file) {
          const url = URL.createObjectURL(file.blob);
          Object.assign(document.createElement("a"), { href: url, download: file.name }).click();
          URL.revokeObjectURL(url);
          return setNote({ kind: "success", text: t("backupLoc.downloaded") });
        }
        setNote({
          kind: "danger",
          text: ["limited", "busy", "network", "csrf"].includes(classify(r))
            ? messageFor(t, r)
            : t("backupLoc.downloadError"),
        });
      },
    });
  }

  /** Nach der Rückfrage verlangt die API wie beim Download das Passwort (Zwischenabfrage über guard). */
  function remove() {
    if (!ask) return;
    const b = ask;
    setAsk(null);
    setNote(null);
    guard({
      title: t("backupLoc.deleteTitle"),
      body: t("backupLoc.deleteReauthBody"),
      cancel: () => undefined,
      action: (pw) => post(urlOf(b), undefined, csrf, "DELETE", { headers: reauthHeaders(pw) }),
      done: (r) => {
        if (r.status === 401) return toLogin();
        if (r.status !== 204) return setNote({ kind: "danger", text: t("backupLoc.deleteError") });
        setNote({ kind: "success", text: t("backupLoc.deleted") });
        void load();
      },
    });
  }

  const rows = backupRows(data?.items ?? []);
  const canRun = state === "ready" && (data?.keep ?? 0) > 0;
  const place = (b: BackupRow) =>
    t(b.location === "s3" ? "backupLoc.placeS3" : "backupLoc.placeServer");
  const current = (b: BackupRow) =>
    b.createdAt === rows[0]?.createdAt && b.location === rows[0]?.location;

  return (
    <section
      id="backup"
      aria-labelledby="backup-title"
      className="panel s12 flush"
      aria-busy={state === "loading" || undefined}
    >
      <div className="panel-head">
        <h2 id="backup-title">{t("backup.title")}</h2>
        {canRun && (
          <Button
            type="button"
            kind="secondary"
            busy={running}
            busyLabel={t("backup.running")}
            onClick={run}
          >
            <Icon name="history" size={20} />
            {t("backup.runNow")}
          </Button>
        )}
      </div>
      <div className="panel-body stack4">
        {state === "ready" && (
          <>
            <p className="help">
              {(data?.keep ?? 0) > 0 ? t("backup.intro", { keep: data!.keep }) : t("backup.off")}
            </p>
            <p className="help">{t("backup.scopeNote")}</p>
          </>
        )}
        {target && (
          <BackupTarget
            t={t}
            csrf={csrf}
            initial={target}
            guard={guard}
            onSaved={() => void load()}
          />
        )}
        <div aria-live="polite">{note && <Notice kind={note.kind}>{note.text}</Notice>}</div>
        {state === "loading" && slow && <p role="status">{t("backup.loading")}</p>}
        {state === "loading" && !data && <Spinner />}
        {state === "error" && (
          <Notice kind="danger">
            <p>{t("backupLoc.loadError")}</p>
            <button type="button" className="btn btn-secondary" onClick={() => void load()}>
              {t("app.retry")}
            </button>
          </Notice>
        )}
        {data?.s3Error && (
          <Notice kind="warning">
            {t("backupLoc.s3Error", { reason: t(backupReasonKey(data.s3Error)) })}
          </Notice>
        )}
        {state === "ready" &&
          data &&
          isStale(data.items.filter((b) => b.location === "server")) &&
          (data.keep ?? 0) > 0 && <Notice kind="warning">{t("backup.stale")}</Notice>}
      </div>
      <div id="bk-list" tabIndex={-1}>
        {state === "ready" && rows.length === 0 && (
          <p className="help panel-body">{t("backupLoc.listEmpty")}</p>
        )}
        {rows.length > 0 && (
          <>
            <div className="tbl-wrap only-tbl">
              <table className="tbl">
                <caption className="visually-hidden">{t("backup.listLabel")}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t("backup.colDate")}</th>
                    <th scope="col">{t("backup.colSize")}</th>
                    <th scope="col">{t("backupLoc.colPlace")}</th>
                    <th scope="col">{t("media.colStatus")}</th>
                    <th scope="col" className="r">
                      {t("media.colActions")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((b) => (
                    <tr key={b.location + b.id}>
                      <td className="num">{formatDateTime(b.createdAt, locale)}</td>
                      <td className="num">{formatBytes(b.sizeBytes, locale)}</td>
                      <td>
                        <Place t={t} location={b.location} />
                      </td>
                      <td>
                        <Pill
                          kind={current(b) ? "ok" : undefined}
                          icon={current(b) ? "circleCheck" : "history"}
                        >
                          {t(current(b) ? "backupLoc.current" : "backupLoc.older")}
                        </Pill>
                      </td>
                      <td className="a r">
                        <Actions
                          t={t}
                          b={b}
                          busy={downloading === b.id + b.location}
                          onDownload={download}
                          onDelete={setAsk}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="keycards only-list backup-cards" aria-label={t("backup.listLabel")}>
              {rows.map((b) => (
                <li key={b.location + b.id}>
                  <div className="kc-top">
                    <div>
                      <b className="num">{formatDateTime(b.createdAt, locale)}</b>
                      <span className="m num">{formatBytes(b.sizeBytes, locale)}</span>
                    </div>
                    <Actions
                      t={t}
                      b={b}
                      busy={downloading === b.id + b.location}
                      onDownload={download}
                      onDelete={setAsk}
                    />
                  </div>
                  <div className="pillrow">
                    <Place t={t} location={b.location} />
                    <Pill
                      kind={current(b) ? "ok" : undefined}
                      icon={current(b) ? "circleCheck" : "history"}
                    >
                      {t(current(b) ? "backupLoc.current" : "backupLoc.older")}
                    </Pill>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <ConfirmDialog
        open={ask !== null}
        title={t("backupLoc.deleteTitle")}
        body={
          ask
            ? t("backupLoc.deleteBody", {
                date: formatDateTime(ask.createdAt, locale),
                place: place(ask),
              })
            : ""
        }
        confirmLabel={t("backupLoc.deleteConfirm")}
        cancelLabel={t("reauth.cancel")}
        busyLabel={t("backupLoc.delete")}
        busy={false}
        onCancel={() => setAsk(null)}
        onConfirm={remove}
      />
    </section>
  );
}
