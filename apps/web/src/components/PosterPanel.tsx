import { useRef, useState } from "react";
import { createT, type Key, type Locale } from "@hysocial/i18n";
import { relUrl, type MediaFile, type MediaItem } from "../lib/media.ts";
import {
  POSTER_ACCEPT,
  checkPosterFile,
  clock,
  pickPosterFrame,
  posterSpec,
  ratioLabel,
  resetPoster,
  uploadPoster,
  type PosterResult,
  type PosterType,
} from "../lib/poster.ts";
import { Sheet } from "./Sheet.tsx";
import { Icon, IconBtn, Notice, Pill, type T } from "./ui.tsx";

type Detail = MediaItem & { files: MediaFile[] };

type Props = {
  locale: Locale;
  csrf: string;
  item: MediaItem & { type: PosterType };
  files: MediaFile[];
  /** Neuer Stand des Beitrags nach Hochladen, Wählen oder Zurücksetzen. */
  onChange: (detail: Detail) => void;
  onSay: (text: string) => void;
};

/** Seitenverhältnis der Datei, ohne sie hochzuladen (für den Hinweis "anderes Format"). */
function readRatio(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => (
      resolve(ratioLabel(img.naturalWidth, img.naturalHeight)),
      URL.revokeObjectURL(url)
    );
    img.onerror = () => (resolve(null), URL.revokeObjectURL(url));
    img.src = url;
  });
}

/** Panel "Titelbild" von Video und Reel: Vorschau im harten Format, drei Icon-Aktionen, Zustände, "So erscheint es". */
export default function PosterPanel({ locale, csrf, item, files, onChange, onSay }: Props) {
  const t = createT(locale);
  const spec = posterSpec(item.type);
  const reel = item.type === "reel";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Key | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [rev, setRev] = useState(0); // Cache-Umgehung nach einer Änderung (gleiche Adresse, neues Bild)
  const input = useRef<HTMLInputElement>(null);

  const custom = item.posterSource === "custom";
  const file =
    files.find((f) => f.variant === "poster") ?? files.find((f) => f.variant === "thumb");
  const src = file ? `${relUrl(file.url)}${file.url.includes("?") ? "&" : "?"}v=${rev}` : null;

  function applied(r: PosterResult, text: Key, ratioHint: string | null = null) {
    setBusy(false);
    if (!r.ok) {
      if (r.status === 401) return location.assign(`/login?lang=${locale}&status=expired`);
      return setError(r.key);
    }
    setRev((n) => n + 1);
    onChange(r.detail);
    setWarn(r.ratioMismatch ? (ratioHint ?? spec.ratio) : null);
    onSay(t(text));
  }

  async function upload(f: File) {
    setError(null);
    setWarn(null);
    const problem = checkPosterFile(f);
    if (problem) return setError(problem);
    setBusy(true);
    const got = await readRatio(f);
    applied(await uploadPoster(item.id, f, csrf), "poster.saved", got);
  }

  async function reset() {
    setError(null);
    setWarn(null);
    setBusy(true);
    applied(await resetPoster(item.id, csrf), "poster.resetDone");
  }

  const preview = (css: string, label?: string) => (
    <div
      className="pvb"
      style={{ aspectRatio: css }}
      role={label ? "img" : undefined}
      aria-label={label}
    >
      {src ? <img src={src} alt="" /> : <Icon name={item.type} />}
    </div>
  );
  const where = (key: Key, css: string) => {
    return (
      <div className="pv">
        {preview(css)}
        <span>{t(key)}</span>
      </div>
    );
  };

  return (
    <section className="panel stack4" aria-labelledby="h-poster" id="poster">
      <div className="panel-head">
        <h2 id="h-poster">{t("poster.title")}</h2>
        {custom ? (
          <Pill kind="acc" icon="image">
            {t("poster.stateCustom")}
          </Pill>
        ) : (
          <Pill icon="replay">{t("poster.stateAuto")}</Pill>
        )}
      </div>
      <p className="help">{t("poster.intro")}</p>
      <div
        className="ptbox"
        style={{
          aspectRatio: spec.css,
          width: reel ? "min(100%, 11rem)" : "100%",
          maxWidth: reel ? undefined : "28rem",
        }}
        role="img"
        aria-label={t("poster.previewLabel", { ratio: spec.ratio })}
      >
        {src ? <img src={src} alt="" /> : <Icon name={item.type} />}
        {busy && (
          <div className="ptbusy" role="status">
            <Icon name="hourglass" />
            <span>{t("poster.loading")}</span>
          </div>
        )}
      </div>
      <div className="rowacts" role="group" aria-label={t("poster.title")}>
        <IconBtn
          icon="photoUp"
          label={t("poster.upload")}
          disabled={busy}
          onClick={() => input.current?.click()}
        />
        <IconBtn
          icon="camera"
          label={t("poster.pick")}
          disabled={busy}
          onClick={() => setPicking(true)}
        />
        <IconBtn
          icon="replay"
          label={t("poster.reset")}
          disabled={busy || !custom}
          onClick={reset}
        />
        <input
          ref={input}
          type="file"
          hidden
          accept={POSTER_ACCEPT}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = ""; // dieselbe Datei darf erneut gewählt werden
            if (f) void upload(f);
          }}
        />
      </div>
      <p className="help">
        {t("poster.formatHint", { max: spec.max, min: spec.min })}{" "}
        {t("poster.cropHint", { ratio: spec.ratio })}
        {!custom && ` ${t("poster.autoNote")}`}
      </p>
      {error && (
        <Notice kind="danger">
          <p>{t(error, { max: spec.max, min: spec.min })}</p>
        </Notice>
      )}
      {warn && (
        <Notice kind="warning">
          <p>{t("poster.ratioWarn", { got: warn, ratio: spec.ratio })}</p>
        </Notice>
      )}
      <div>
        <span className="lbl-t">{t("poster.whereTitle")}</span>
        <div className="pv-strip">
          {where("poster.whereFeed", spec.css)}
          {where("poster.whereStart", spec.css)}
          {where("poster.whereSearch", "1 / 1")}
          {where("poster.whereShare", "1.91 / 1")}
        </div>
      </div>
      {picking && (
        <FramePicker
          t={t}
          locale={locale}
          item={item}
          files={files}
          onClose={() => setPicking(false)}
          onPick={async (sec) => {
            setError(null);
            setWarn(null);
            setBusy(true);
            const r = await pickPosterFrame(item.id, sec, csrf);
            applied(r, "poster.saved");
            return r.ok;
          }}
        />
      )}
    </section>
  );
}

/** Sheet "Bild aus Video wählen": Video im Zielformat, Schieberegler "Position im Video", Übernehmen. */
function FramePicker({
  t,
  locale,
  item,
  files,
  onClose,
  onPick,
}: {
  t: T;
  locale: Locale;
  item: MediaItem & { type: PosterType };
  files: MediaFile[];
  onClose: () => void;
  onPick: (sec: number) => Promise<boolean>;
}) {
  const spec = posterSpec(item.type);
  const reel = item.type === "reel";
  const total = (item.durationMs ?? 0) / 1000;
  const web = files.find((f) => f.variant === "web");
  const [pos, setPos] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const sec = (pos / 1000) * total;

  return (
    <Sheet locale={locale} title={t("poster.pickTitle")} onClose={onClose}>
      <div className="stack4">
        <div
          className="ptbox"
          style={{ aspectRatio: spec.css, width: reel ? "min(100%, 12rem)" : "100%" }}
        >
          {web && (
            <video
              ref={video}
              src={`${relUrl(web.url)}#t=0.1`}
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
              tabIndex={-1}
            />
          )}
        </div>
        <div className="field">
          <label htmlFor="pick-pos">{t("poster.pickSlider")}</label>
          <input
            id="pick-pos"
            className="range"
            type="range"
            min={0}
            max={1000}
            value={pos}
            aria-valuetext={clock(sec)}
            onChange={(e) => {
              const p = Number(e.target.value);
              setPos(p);
              if (video.current) video.current.currentTime = (p / 1000) * total;
            }}
          />
          <span className="mcount" aria-hidden="true">
            {clock(sec)}
          </span>
        </div>
        {failed && (
          <Notice kind="danger">
            <p>{t("media.saveError")}</p>
          </Notice>
        )}
        <button
          type="button"
          className="btn btn-primary btn-block"
          aria-busy={busy || undefined}
          disabled={!web || busy}
          onClick={async () => {
            setBusy(true);
            setFailed(false);
            const ok = await onPick(Math.min(sec, total));
            setBusy(false);
            if (ok) onClose();
            else setFailed(true);
          }}
        >
          <Icon name="check" size={24} />
          {t("poster.pickApply")}
        </button>
      </div>
    </Sheet>
  );
}
