import { useState } from "react";
import { createT, type Key, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatBytes, formatDate, formatDateTime } from "../lib/format.ts";
import { canRetryProcessing, errorKey, typeKey, type MediaItem } from "../lib/media.ts";
import { storageShares, type BackupRow, type Overview } from "../lib/overview.ts";
import { Chip, DeleteDialog, MediaThumb } from "./MediaParts.tsx";
import { Icon, IconBtn, IconLink, Notice, Pill, Spinner, useToast } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  notesEnabled: boolean;
  /** Je null, wenn der Abruf auf dem Server scheiterte (Ladefehler mit "Erneut versuchen"). */
  overview: Overview | null;
  recent: MediaItem[] | null;
  queue: { processing: MediaItem[]; failed: MediaItem[] } | null;
  draftCount: number;
  backups: { keep: number; target: "server" | "s3"; items: BackupRow[] } | null;
};

/** Übersicht (m5-spec 7): Schnellaktionen, Kennzahlen, Zuletzt veröffentlicht, Verarbeitung, Zustand, Sicherungen. Keine Aufrufe oder Wiedergaben. */
export default function Dashboard(props: Props) {
  const { locale, csrf, notesEnabled, overview, recent, queue, draftCount } = props;
  const t = createT(locale);
  const [failed, setFailed] = useState(queue?.failed ?? []);
  const [processing, setProcessing] = useState(queue?.processing ?? []);
  const [backups, setBackups] = useState(props.backups);
  const [running, setRunning] = useState(false);
  const [target, setTarget] = useState<MediaItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [toast, say] = useToast();

  const q = `?lang=${locale}`;
  const titleOf = (i: MediaItem) => i.title || t("media.untitled");
  const expired = () => location.assign(`/login?lang=${locale}&status=expired`);
  const bytes = (n: number) => formatBytes(n, locale);

  async function retry(i: MediaItem) {
    setRetrying(i.id);
    const r = await post<MediaItem>(`/api/media/${i.id}/retry`, undefined, csrf);
    setRetrying(null);
    if (r.status === 401) return expired();
    if (r.status !== 200) return say(t("media.saveError"));
    setFailed((l) => l.filter((x) => x.id !== i.id));
    setProcessing((l) => [{ ...i, ...r.data }, ...l]);
  }

  async function remove() {
    if (!target || deleting) return;
    setDeleting(true);
    setDeleteFailed(false);
    const r = await post(`/api/media/${target.id}`, undefined, csrf, "DELETE");
    setDeleting(false);
    if (r.status === 401) return expired();
    if (r.status !== 204 && r.status !== 404) return setDeleteFailed(true);
    setFailed((l) => l.filter((x) => x.id !== target.id));
    setTarget(null);
    say(t("media.deleted"));
  }

  async function backupNow() {
    if (running) return;
    setRunning(true);
    const r = await post("/api/backup/run", undefined, csrf);
    if (r.status === 401) return expired();
    if (r.status === 200) {
      const list = await post<{ items: BackupRow[] }>("/api/backups", undefined, undefined, "GET");
      if (list.status === 200) setBackups((b) => (b ? { ...b, items: list.data.items } : b));
      say(t("backup.runDone"));
    } else
      say(t(r.status === 409 && r.data.error === "busy" ? "backup.runBusy" : "backup.runError"));
    setRunning(false);
  }

  const qa: {
    href: string | null;
    icon: "photoUp" | "note" | "podcast" | "folderPlus";
    title: Key;
    help: Key;
  }[] = [
    {
      href: `/admin/upload${q}`,
      icon: "photoUp",
      title: "newSheet.media",
      help: "newSheet.mediaHelp",
    },
    {
      href: notesEnabled ? `/admin/notes?open=compose&lang=${locale}` : null,
      icon: "note",
      title: "newSheet.note",
      help: notesEnabled ? "newSheet.noteHelp" : "newSheet.noteOff",
    },
    {
      href: `/admin/upload?type=podcast&lang=${locale}`,
      icon: "podcast",
      title: "newSheet.podcast",
      help: "newSheet.podcastHelp",
    },
    {
      href: `/admin/collections/new${q}`,
      icon: "folderPlus",
      title: "dash.qaCollection",
      help: "dash.qaCollectionHelp",
    },
  ];
  const shares = overview ? storageShares(overview.storage) : null;
  const total = overview
    ? overview.storage.videos + overview.storage.images + overview.storage.audio
    : 0;
  const empty =
    overview !== null &&
    overview.published + overview.processing + overview.failed === 0 &&
    (recent?.length ?? 0) === 0;

  function loadError() {
    return (
      <Notice kind="danger">
        <p>{t("admin.loadError")}</p>
        <a href={`/admin${q}`}>{t("app.retry")}</a>
      </Notice>
    );
  }

  return (
    <div>
      <div className="phead">
        <div className="ttl">
          <h1>
            <Icon name="dashboard" size={24} />
            {t("adminNav.overview")}
          </h1>
        </div>
        <div className="acts">
          <a
            className="iconbtn no-md"
            href={`/${q}`}
            aria-label={t("adminBar.toSite")}
            data-tip={t("adminBar.toSite")}
          >
            <Icon name="externalLink" size={24} />
          </a>
          <a className="btn btn-secondary only-md" href={`/${q}`}>
            <Icon name="externalLink" size={24} />
            {t("adminBar.toSite")}
          </a>
        </div>
        <p className="sub">{t("dash.sub")}</p>
      </div>

      <div className="grid12">
        {draftCount > 0 && (
          <a className="draftcard" href={`/admin/media?ai=1&lang=${locale}`}>
            <Icon name="robot" size={24} />
            <span>
              <b>{t(draftCount === 1 ? "dash.draftOne" : "dash.draftsTitle", { n: draftCount })}</b>
              <small>{t("dash.draftsBody")}</small>
            </span>
            <span className="btn btn-primary">
              {t("dash.draftsCta")}
              <Icon name="arrowRight" size={24} />
            </span>
          </a>
        )}

        {qa.map((a) =>
          a.href ? (
            <a key={a.title} className="qa s3" href={a.href}>
              <span className="ico">
                <Icon name={a.icon} size={24} />
              </span>
              <span>
                <b>{t(a.title)}</b>
                <small>{t(a.help)}</small>
              </span>
            </a>
          ) : (
            <div key={a.title} className="qa s3 off" aria-disabled="true">
              <span className="ico">
                <Icon name={a.icon} size={24} />
              </span>
              <span>
                <b>{t(a.title)}</b>
                <small>{t(a.help)}</small>
              </span>
            </div>
          ),
        )}

        {!overview ? (
          <div className="s12">{loadError()}</div>
        ) : (
          <>
            <a className="kpi s3" href={`/admin/media${q}`}>
              <div className="top">
                <span>{t("dash.live")}</span>
                <Icon name="circleCheck" size={24} />
              </div>
              <div className="val num">{overview.published}</div>
              <div className="hint">{t("dash.liveHint", { n: overview.publishedWeek })}</div>
            </a>
            <a className="kpi s3" href={`/admin/media${q}`}>
              <div className="top">
                <span>{t("dash.processing")}</span>
                <Icon name="hourglass" size={24} />
              </div>
              <div className="val num">{overview.processing}</div>
              <div className="hint">{t("dash.processingHint")}</div>
            </a>
            <a className={`kpi s3${overview.failed > 0 ? " bad" : ""}`} href={`/admin/media${q}`}>
              <div className="top">
                <span>{t("dash.failed")}</span>
                <Icon name="warning" size={24} />
              </div>
              <div className="val num">{overview.failed}</div>
              <div className="hint">{t(overview.failed > 0 ? "dash.failedHint" : "dash.ok")}</div>
            </a>
            <div className="kpi s3">
              <div className="top">
                <span>{t("dash.storage")}</span>
                <Icon name="database" size={24} />
              </div>
              <div className="val num">{bytes(total)}</div>
              <div className="hint">{t("dash.storageSplit")}</div>
            </div>
          </>
        )}

        <section className="panel s7" aria-labelledby="h-rec">
          <div className="panel-head">
            <h2 id="h-rec">{t("dash.recent")}</h2>
            <a className="linkrow" href={`/admin/media${q}`}>
              {t("dash.allPosts")}
              <Icon name="arrowRight" size={24} />
            </a>
          </div>
          {recent === null ? (
            loadError()
          ) : recent.length === 0 ? (
            <div className="empty">
              <Icon name="stack" size={24} />
              <h2>{t("media.emptyTitle")}</h2>
              {empty && <p>{t("media.emptyBody")}</p>}
              <a className="btn btn-primary" href={`/admin/upload${q}`}>
                <Icon name="upload" size={24} />
                {t("upload.choose")}
              </a>
            </div>
          ) : (
            <ul className="rows">
              {recent.map((i) => (
                <li key={i.id}>
                  <MediaThumb
                    type={i.type}
                    previewUrl={i.previewUrl}
                    fromAi={i.createdVia === "ai"}
                    aiLabel={t("ai.fromAi")}
                  />
                  <div>
                    <b>{titleOf(i)}</b>
                    <span className="m">
                      <Icon name={i.type} size={16} />
                      {t(typeKey(i.type))}
                      <span aria-hidden="true">·</span>
                      <time dateTime={i.createdAt} suppressHydrationWarning>
                        {formatDate(i.createdAt, locale)}
                      </time>
                    </span>
                  </div>
                  <div className="rowacts">
                    <IconLink
                      icon="pencil"
                      label={t("media.editAria", { title: titleOf(i) })}
                      href={`/admin/media/${i.id}${q}`}
                    />
                    <IconLink
                      icon="externalLink"
                      label={t("media.viewAria", { title: titleOf(i) })}
                      href={`/p/${i.publicId}`}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel s5" aria-labelledby="h-queue">
          <div className="panel-head">
            <h2 id="h-queue">{t("dash.queue")}</h2>
          </div>
          {queue === null ? (
            loadError()
          ) : processing.length + failed.length === 0 ? (
            <p className="help">{t("dash.queueEmpty")}</p>
          ) : (
            <ul className="rows">
              {processing.map((i) => (
                <li key={i.id}>
                  <MediaThumb type={i.type} previewUrl={i.previewUrl} />
                  <div>
                    <b>{titleOf(i)}</b>
                    <div className="pillrow">
                      <Chip kind={i.status} t={t} />
                    </div>
                  </div>
                  <span />
                </li>
              ))}
              {failed.map((i) => (
                <li key={i.id}>
                  <MediaThumb type={i.type} previewUrl={i.previewUrl} />
                  <div>
                    <b>{titleOf(i)}</b>
                    <span className="m bad">
                      <Icon name="warning" size={16} />
                      {t(errorKey(i.error))}
                    </span>
                  </div>
                  <div className="rowacts">
                    {canRetryProcessing(i.error) && (
                      <IconBtn
                        icon="replay"
                        label={t("media.retry")}
                        aria-busy={retrying === i.id || undefined}
                        onClick={() => retrying === null && void retry(i)}
                      />
                    )}
                    <IconBtn
                      icon="trash"
                      danger
                      label={t("media.deleteAria", { title: titleOf(i) })}
                      onClick={() => (setDeleteFailed(false), setTarget(i))}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="panel s5" aria-labelledby="h-health">
          <div className="panel-head">
            <h2 id="h-health">{t("dash.health")}</h2>
          </div>
          {!overview || !shares ? (
            loadError()
          ) : (
            <>
              <dl className="kv">
                <div>
                  <dt>
                    <Icon name="server" size={24} />
                    {t("dash.worker")}
                  </dt>
                  <dd>
                    {overview.worker === "ok" ? (
                      <Pill kind="ok" icon="circleCheck">
                        {t("dash.running")}
                      </Pill>
                    ) : (
                      <Pill kind="bad" icon="warning">
                        {t("dash.stalled")}
                      </Pill>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>
                    <Icon name="database" size={24} />
                    {t("dash.database")}
                  </dt>
                  <dd>
                    <Pill kind="ok" icon="circleCheck">
                      {t("dash.ok")}
                    </Pill>
                  </dd>
                </div>
                <div>
                  <dt>
                    <Icon name="cloud" size={24} />
                    {t("dash.storage")}
                  </dt>
                  <dd>{bytes(total)}</dd>
                </div>
              </dl>
              {overview.worker !== "ok" && (
                <Notice kind="warning">
                  <p>{t("dash.stalledHint")}</p>
                </Notice>
              )}
              <div className="gauge stack" role="img" aria-label={t("dash.storageSplit")}>
                <i style={{ "--v": shares.videos } as React.CSSProperties} />
                <i style={{ "--v": shares.images } as React.CSSProperties} />
                <i style={{ "--v": shares.audio } as React.CSSProperties} />
              </div>
              <div className="legend">
                <span>
                  {t("media.typeVideos")} {bytes(overview.storage.videos)}
                </span>
                <span>
                  {t("media.typeImages")} {bytes(overview.storage.images)}
                </span>
                <span>
                  {t("media.typePodcasts")} {bytes(overview.storage.audio)}
                </span>
              </div>
            </>
          )}
        </section>

        <section className="panel s7" aria-labelledby="h-bk">
          <div className="panel-head">
            <h2 id="h-bk">{t("backup.title")}</h2>
            <button
              type="button"
              className="btn btn-secondary"
              aria-busy={running || undefined}
              disabled={!backups || backups.keep < 1}
              onClick={() => void backupNow()}
            >
              {running ? <Spinner /> : <Icon name="history" size={24} />}
              {running ? t("backup.running") : t("backup.runNow")}
            </button>
          </div>
          {backups === null ? (
            loadError()
          ) : backups.items.length === 0 ? (
            <p className="help">{t(backups.keep < 1 ? "backup.off" : "backup.emptyBody")}</p>
          ) : (
            <ul className="rows">
              {backups.items.slice(0, 3).map((b, n) => (
                <li key={`${b.location}-${b.id}`}>
                  <span className="th">
                    <Icon name={b.location === "s3" ? "cloud" : "database"} size={24} />
                  </span>
                  <div>
                    <b className="num">{formatDateTime(b.createdAt, locale)}</b>
                    <span className="m">{bytes(b.sizeBytes)}</span>
                  </div>
                  {n === 0 ? (
                    <Pill kind="ok" icon="circleCheck">
                      {t("dash.current")}
                    </Pill>
                  ) : (
                    <span />
                  )}
                </li>
              ))}
            </ul>
          )}
          {backups?.target === "server" && (
            <Notice kind="warning">
              <p>{t("backup.sameDiskNote")}</p>
            </Notice>
          )}
        </section>
      </div>

      <DeleteDialog
        t={t}
        open={target !== null}
        title={target ? titleOf(target) : ""}
        busy={deleting}
        failed={deleteFailed}
        onCancel={() => setTarget(null)}
        onConfirm={remove}
      />
      {toast}
    </div>
  );
}
