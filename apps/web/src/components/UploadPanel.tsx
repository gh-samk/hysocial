import { useEffect, useReducer, useRef, useState } from "react";
import { createT, type Key, type Locale } from "@hysocial/i18n";
import { formatBytes } from "../lib/format.ts";
import { MEDIA_TYPES, typeKey, type MediaType } from "../lib/media.ts";
import { hasPoster } from "../lib/poster.ts";
import { findStoredUploads, startUpload, type UploadHandle } from "../lib/upload.ts";
import {
  ACCEPT,
  canRetryUpload,
  isActive,
  isUnfinished,
  nextToStart,
  percent,
  transition,
  validateFile,
  type UploadError,
  type UploadEvent,
  type UploadStatus,
} from "../lib/uploadState.ts";
import { Icon, IconBtn, IconLink, Notice, type T } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  maxBytes: number;
  /** Vorgewählter Typ (Standard: Bild), z. B. Podcast aus dem "+"-Sheet (?type=podcast). */
  initialType?: MediaType;
};

type Item = {
  id: string;
  file: File;
  type: MediaType;
  status: UploadStatus;
  sent: number;
  confirm: boolean;
  error: UploadError | null;
  mediaId: string | null;
};
type Action =
  | { kind: "add"; items: Item[] }
  | {
      kind: "event";
      id: string;
      event: UploadEvent;
      sent?: number;
      error?: UploadError;
      mediaId?: string;
    }
  | { kind: "confirm"; id: string; on: boolean }
  | { kind: "remove"; ids: string[] };

function reduce(items: Item[], a: Action): Item[] {
  switch (a.kind) {
    case "add":
      return [...items, ...a.items];
    case "remove":
      return items.filter((i) => !a.ids.includes(i.id));
    case "confirm":
      return items.map((i) => (i.id === a.id ? { ...i, confirm: a.on } : i));
    case "event":
      return items.map((i) => {
        if (i.id !== a.id) return i;
        const status = transition(i.status, a.event);
        if (status === i.status && a.event !== "progress") return i;
        return {
          ...i,
          status,
          sent: a.sent ?? (a.event === "success" ? i.file.size : i.sent),
          error: a.event === "fail" ? (a.error ?? "failed") : a.event === "again" ? null : i.error,
          confirm: status === "done" || status === "error" ? false : i.confirm,
          mediaId: a.mediaId ?? i.mediaId,
        };
      });
  }
}

const ERROR_KEYS: Record<UploadError, Key> = {
  tooLarge: "upload.errorTooLarge",
  type: "upload.errorType",
  empty: "upload.errorEmpty",
  failed: "upload.errorFailed",
  session: "upload.errorSession",
};
const STATUS_KEYS: Partial<Record<UploadStatus, Key>> = {
  waiting: "upload.waiting",
  uploading: "upload.uploading",
  paused: "upload.paused",
  retrying: "upload.retrying",
  offline: "upload.offline",
  done: "upload.done",
};

export default function UploadPanel({ locale, csrf, maxBytes, initialType = "image" }: Props) {
  const t = createT(locale);
  const [items, dispatch] = useReducer(reduce, []);
  const [type, setType] = useState<MediaType>(initialType);
  const [drag, setDrag] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [stored, setStored] = useState<string | null>(null);
  const handles = useRef(new Map<string, UploadHandle>());
  const input = useRef<HTMLInputElement>(null);
  const idCounter = useRef(0);

  useEffect(() => setStored(findStoredUploads()[0] ?? null), []);

  function add(files: FileList | File[]) {
    const added: Item[] = [...files].map((file) => {
      const error = validateFile(file, type, maxBytes);
      return {
        id: `u${++idCounter.current}`,
        file,
        type,
        status: error ? "error" : "waiting",
        sent: 0,
        confirm: false,
        error,
        mediaId: null,
      };
    });
    if (added.length) {
      dispatch({ kind: "add", items: added });
      setStored(null);
    }
  }

  // Eine Datei zur Zeit, in Auswahlreihenfolge.
  const next = nextToStart(items);
  useEffect(() => {
    const item = items.find((i) => i.id === next);
    if (!item) return;
    const id = item.id;
    const ev = (event: UploadEvent, rest: Partial<Extract<Action, { kind: "event" }>> = {}) =>
      dispatch({ kind: "event", id, event, ...rest });
    ev("start");
    handles.current.set(
      id,
      startUpload(item.file, item.type, csrf, {
        onProgress: (sent) => ev("progress", { sent }),
        onRetry: () => ev("retrying"),
        onSuccess: (mediaId) => {
          handles.current.delete(id);
          ev("success", { mediaId });
          setAnnounce(t("upload.announceDone", { name: item.file.name }));
          window.dispatchEvent(new Event("hysocial:media-changed"));
        },
        onError: (error) => {
          handles.current.delete(id);
          ev("fail", { error });
        },
      }),
    );
    // t und csrf ändern sich während des Uploads nicht; nur der nächste wartende Upload startet ihn
  }, [next]);

  // Verbindung weg: tus nicht weiter anrennen lassen; zurück: fortsetzen.
  useEffect(() => {
    const off = () => {
      for (const i of items)
        if (i.status === "uploading" || i.status === "retrying") {
          dispatch({ kind: "event", id: i.id, event: "offline" });
          void handles.current.get(i.id)?.pause();
        }
    };
    const on = () => {
      for (const i of items)
        if (i.status === "offline") {
          dispatch({ kind: "event", id: i.id, event: "online" });
          handles.current.get(i.id)?.resume();
        }
    };
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => {
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
    };
  }, [items]);

  const unfinished = items.some((i) => isUnfinished(i.status));
  useEffect(() => {
    if (!unfinished) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault(); // der Browser zeigt seinen eigenen Text
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unfinished]);

  function pause(i: Item) {
    dispatch({ kind: "event", id: i.id, event: "pause" });
    void handles.current.get(i.id)?.pause();
  }
  function resume(i: Item) {
    dispatch({ kind: "event", id: i.id, event: "resume" });
    handles.current.get(i.id)?.resume();
  }
  function remove(i: Item) {
    // Fokus auf den nächsten Eintrag, sonst auf den Dateiwähler
    const li = document.getElementById(`upload-${i.id}`);
    const target =
      li?.nextElementSibling?.querySelector<HTMLElement>("button, a") ??
      document.getElementById("upload-choose");
    const h = handles.current.get(i.id);
    handles.current.delete(i.id);
    void h?.cancel();
    dispatch({ kind: "remove", ids: [i.id] });
    requestAnimationFrame(() => target?.focus());
  }
  // Wartende haben noch nichts hochgeladen: ohne Rückfrage entfernen.
  const cancel = (i: Item) =>
    i.status === "waiting" || i.status === "error"
      ? remove(i)
      : dispatch({ kind: "confirm", id: i.id, on: true });

  const hasDone = items.some((i) => i.status === "done");

  return (
    <div className="grid12" aria-labelledby="upload-title">
      <div className="s7 stack4">
        {stored && (
          <Notice kind="info">
            <p>{t("upload.resumeHint", { name: stored })}</p>
          </Notice>
        )}

        <div className="field">
          <span className="lbl-t" id="upload-type">
            {t("upload.typeLegend")}
          </span>
          <div className="segment scroll" role="group" aria-labelledby="upload-type">
            {MEDIA_TYPES.map((v) => (
              <button key={v} type="button" aria-pressed={type === v} onClick={() => setType(v)}>
                <Icon name={v} size={24} />
                {t(typeKey(v))}
              </button>
            ))}
          </div>
          <p className="help">{t("upload.typeHelp")}</p>
        </div>

        <div
          className={`drop${drag ? " active" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            add(e.dataTransfer.files);
          }}
        >
          <Icon name="cloud" size={24} />
          <b>{drag ? t("upload.dropActive") : t("upload.drop")}</b>
          <span className="muted xs">
            {t(type === "podcast" ? "upload.formatsAudio" : "upload.formats")}
          </span>
          <input
            ref={input}
            id="upload-input"
            className="visually-hidden"
            type="file"
            multiple
            accept={ACCEPT[type]}
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              add(e.target.files ?? []);
              e.target.value = ""; // dieselbe Datei darf erneut gewählt werden
            }}
          />
          <button
            type="button"
            id="upload-choose"
            className="btn btn-primary"
            onClick={() => input.current?.click()}
          >
            <Icon name="upload" size={24} />
            {t("upload.choose")}
          </button>
          <span className="help">{t("upload.limit", { max: formatBytes(maxBytes, locale) })}</span>
          <span className="help">{t("upload.multiple")}</span>
        </div>

        {items.length > 0 && (
          <section className="panel" aria-labelledby="upload-title">
            <div className="panel-head">
              <h2 id="upload-title">{t("upload.queue")}</h2>
              {hasDone && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() =>
                    dispatch({
                      kind: "remove",
                      ids: items.filter((i) => i.status === "done").map((i) => i.id),
                    })
                  }
                >
                  {t("upload.clearDone")}
                </button>
              )}
            </div>
            <ul aria-label={t("upload.queueLabel")}>
              {items.map((i) => (
                <UploadRow
                  key={i.id}
                  t={t}
                  locale={locale}
                  item={i}
                  maxBytes={maxBytes}
                  onPause={() => pause(i)}
                  onResume={() => resume(i)}
                  onCancel={() => cancel(i)}
                  onCancelNo={() => dispatch({ kind: "confirm", id: i.id, on: false })}
                  onCancelYes={() => remove(i)}
                  onRetry={() => dispatch({ kind: "event", id: i.id, event: "again" })}
                />
              ))}
            </ul>
          </section>
        )}
      </div>

      <aside className="panel s5" aria-labelledby="upload-tips">
        <h2 className="panel-h" id="upload-tips">
          {t("upload.tipsTitle")}
        </h2>
        <ul className="ticks">
          {(
            ["upload.tipFormat", "upload.tipRatio", "upload.tipPoster", "upload.tipLeave"] as const
          ).map((k) => (
            <li key={k}>
              <Icon name="circleCheck" size={16} />
              <span>{t(k)}</span>
            </li>
          ))}
        </ul>
      </aside>
      <div className="visually-hidden" aria-live="polite">
        {announce}
      </div>
    </div>
  );
}

type RowProps = {
  t: T;
  locale: Locale;
  item: Item;
  maxBytes: number;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onCancelNo: () => void;
  onCancelYes: () => void;
  onRetry: () => void;
};

function UploadRow({ t, locale, item: i, maxBytes, ...on }: RowProps) {
  const name = i.file.name;
  const pct = percent(i.sent, i.file.size);
  const progressText = t("upload.progress", {
    percent: pct,
    done: formatBytes(i.sent, locale),
    total: formatBytes(i.file.size, locale),
  });
  const showBar =
    i.status === "uploading" ||
    i.status === "paused" ||
    i.status === "retrying" ||
    i.status === "offline";
  const statusKey = STATUS_KEYS[i.status];
  const cancelNo = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (i.confirm) cancelNo.current?.focus();
  }, [i.confirm]);
  const edit = i.mediaId ? `/admin/media/${i.mediaId}?lang=${locale}` : null;

  return (
    <li id={`upload-${i.id}`} className="upl">
      <span className="th">
        <Icon
          name={i.status === "error" ? "warning" : i.status === "done" ? "circleCheck" : "photoUp"}
        />
      </span>
      <div className="upl-main">
        <b className="wrap">{name}</b>
        <span className="help">
          {t(typeKey(i.type))} · {formatBytes(i.file.size, locale)}
        </span>
        {i.status === "error" && i.error ? (
          <span className="err">
            <Icon name="alertCircle" size={16} />
            {t(ERROR_KEYS[i.error], { name, max: formatBytes(maxBytes, locale) })}
          </span>
        ) : (
          <>
            {statusKey && (i.status === "retrying" || i.status === "offline") && (
              <div role="status">
                <Notice kind="warning">{t(statusKey)}</Notice>
              </div>
            )}
            {showBar && (
              <>
                <div
                  className="gauge"
                  style={{ "--v": pct / 100 } as React.CSSProperties}
                  role="progressbar"
                  aria-label={name}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={pct}
                  aria-valuetext={progressText}
                >
                  <i />
                </div>
                <span className="help">
                  {statusKey &&
                    i.status !== "retrying" &&
                    i.status !== "offline" &&
                    `${t(statusKey)} · `}
                  {progressText}
                </span>
              </>
            )}
            {statusKey && (i.status === "waiting" || i.status === "done") && (
              <span className="help">{t(statusKey)}</span>
            )}
          </>
        )}
        {i.confirm && (
          <div className="upl-ask" role="group" aria-label={t("upload.cancelAsk")}>
            <p>{t("upload.cancelAsk")}</p>
            <button
              type="button"
              className="btn btn-secondary"
              ref={cancelNo}
              onClick={on.onCancelNo}
            >
              {t("upload.cancelNo")}
            </button>
            <button type="button" className="btn btn-danger outline" onClick={on.onCancelYes}>
              {t("upload.cancelYes")}
            </button>
          </div>
        )}
      </div>
      {!i.confirm && (
        <div className="rowacts">
          {i.status === "uploading" && (
            <IconBtn icon="pause" label={t("upload.pauseAria", { name })} onClick={on.onPause} />
          )}
          {i.status === "paused" && (
            <IconBtn icon="play" label={t("upload.resumeAria", { name })} onClick={on.onResume} />
          )}
          {i.status === "error" && i.error && canRetryUpload(i.error) && (
            <IconBtn icon="replay" label={t("app.retry")} onClick={on.onRetry} />
          )}
          {i.status === "error" && (
            <IconBtn
              icon="close"
              label={t("upload.removeAria", { name })}
              onClick={on.onCancelYes}
            />
          )}
          {(isActive(i.status) || i.status === "paused" || i.status === "waiting") && (
            <IconBtn icon="close" label={t("upload.cancelAria", { name })} onClick={on.onCancel} />
          )}
          {i.status === "done" && edit && hasPoster(i.type) && (
            <IconLink icon="image" label={t("poster.setLater")} href={`${edit}#poster`} />
          )}
          {i.status === "done" && edit && (
            <IconLink icon="pencil" label={t("media.rowEdit")} href={edit} />
          )}
        </div>
      )}
    </li>
  );
}
