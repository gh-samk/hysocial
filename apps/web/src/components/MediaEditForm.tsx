import { useEffect, useState } from "react";
import { createT, type Key, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { formatBytes, formatDate, formatDuration } from "../lib/format.ts";
import {
  DESCRIPTION_MAX,
  EPISODE_MAX,
  TITLE_MAX,
  VISIBILITIES,
  buildPatch,
  canRetryProcessing,
  charsLeftAnnounce,
  editDirty,
  editValuesOf,
  errorKey,
  isRestrictive,
  relUrl,
  shouldPoll,
  typeKey,
  validateEdit,
  visibilityHelpKey,
  visibilityKey,
  type EditError,
  type EditField,
  type EditValues,
  type MediaFile,
  type MediaItem,
} from "../lib/media.ts";
import { usePoll } from "../lib/usePoll.ts";
import CopyField from "./CopyField.tsx";
import { Chip, DeleteDialog, DraftPill } from "./MediaParts.tsx";
import PosterPanel from "./PosterPanel.tsx";
import StatsPanel from "./StatsPanel.tsx";
import TagInput from "./TagInput.tsx";
import { hasPoster } from "../lib/poster.ts";
import { Button, Field, FieldError, Icon, Notice, Pill, useToast, type T } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  item: MediaItem;
  files: MediaFile[];
  /** Beitrags-URL ohne Pfad (APP_URL). */
  origin: string;
};
type Detail = MediaItem & { files: MediaFile[] };

const FIELD_LABELS: Record<EditField, Key> = {
  title: "media.fieldTitle",
  description: "media.fieldDescription",
  password: "visibility.passwordLabel",
  season: "episode.season",
  episode: "episode.episode",
};

export default function MediaEditForm({
  locale,
  csrf,
  item: first,
  files: firstFiles,
  origin,
}: Props) {
  const t = createT(locale);
  const [item, setItem] = useState(first);
  const [files, setFiles] = useState(firstFiles);
  const [values, setValues] = useState<EditValues>(editValuesOf(first));
  const [errors, setErrors] = useState<Partial<Record<EditField, EditError>>>({});
  const [summary, setSummary] = useState<EditField[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [gone, setGone] = useState(false);
  const [ask, setAsk] = useState<"delete" | "discard" | "publish" | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [toast, say] = useToast();

  const expired = () => location.assign(`/login?lang=${locale}&status=expired`);
  const dirty = editDirty(values, item);
  const title = item.title || t("media.untitled");

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault(); // der Browser zeigt seinen eigenen Text
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
    // t ist pro Sprache konstant
  }, [dirty]);

  // Status und Dateien nachladen, solange verarbeitet wird; die Eingaben bleiben unberührt.
  usePoll(shouldPoll([item]), async () => {
    const r = await post<Detail>(`/api/media/${item.id}`, undefined, undefined, "GET");
    if (r.status === 404) return setGone(true);
    if (r.status !== 200) return;
    const { files: next, ...rest } = r.data;
    setItem((p) => ({ ...p, ...rest, previewUrl: p.previewUrl }));
    setFiles(next);
  });

  const check = (next: EditValues) => validateEdit(next, item);
  function change(patch: Partial<EditValues>) {
    const next = { ...values, ...patch };
    setValues(next);
    setSaved(false);
    // Fehler verschwinden beim Korrigieren, neue entstehen erst beim Verlassen des Feldes (blur)
    const fresh = check(next);
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => fresh[k as EditField])));
    setSummary((s) => s.filter((k) => fresh[k]));
  }
  const blur = (field: EditField) => () =>
    setErrors((e) => ({ ...e, [field]: check(values)[field] }));

  /** Speichern; publish setzt zusätzlich "öffentlich" (KI-Entwurf veröffentlichen, Eingaben gelten mit). */
  async function save(publish = false) {
    if (saving) return false;
    setSaveFailed(false);
    const v: EditValues = publish ? { ...values, visibility: "public", password: "" } : values;
    const found = check(v);
    setErrors(found);
    const fields = (["title", "description", "password", "season", "episode"] as const).filter(
      (f) => found[f],
    );
    setSummary(fields);
    if (fields.length) {
      document.getElementById(fields[0]!)?.focus();
      return false;
    }
    setSaving(true);
    const r = await post<MediaItem>(
      `/api/media/${item.id}`,
      buildPatch(v, item.type),
      csrf,
      "PATCH",
    );
    setSaving(false);
    if (r.status === 401) return void expired();
    if (r.status === 404) return void setGone(true);
    if (r.status !== 200) return void setSaveFailed(true);
    setItem((p) => ({ ...r.data, previewUrl: p.previewUrl }));
    setValues((v) => ({ ...v, password: "", visibility: r.data.visibility }));
    setSaved(true);
    return true;
  }
  const submit = (e: React.SyntheticEvent) => {
    e.preventDefault();
    void save();
  };

  async function confirm() {
    if (deleting || !ask) return;
    if (ask === "publish") {
      setDeleting(true);
      setDeleteFailed(false);
      const ok = await save(true);
      setDeleting(false);
      if (!ok) return setDeleteFailed(true);
      setAsk(null);
      return say(t("ai.published"));
    }
    setDeleting(true);
    setDeleteFailed(false);
    const r = await post(`/api/media/${item.id}`, undefined, csrf, "DELETE");
    if (r.status === 401) return expired();
    if (r.status === 204 || r.status === 404)
      return location.assign(`/admin/media?deleted=1&lang=${locale}`);
    setDeleting(false);
    setDeleteFailed(true);
  }

  async function retry() {
    setRetrying(true);
    const r = await post<MediaItem>(`/api/media/${item.id}/retry`, undefined, csrf);
    setRetrying(false);
    if (r.status === 401) return expired();
    if (r.status === 200) setItem((p) => ({ ...r.data, previewUrl: p.previewUrl }));
  }

  const link = `${origin}/p/${item.publicId}`;

  if (gone)
    return (
      <div className="empty">
        <Icon name="alertCircle" size={24} />
        <h2>{t("media.editNotFoundTitle")}</h2>
        <p>{t("media.editNotFoundBody")}</p>
        <a className="btn btn-secondary" href={`/admin/media?lang=${locale}`}>
          {t("media.editNotFoundLink")}
        </a>
      </div>
    );

  const showLink = item.status === "ready" && item.visibility !== "private";
  const hint =
    item.status === "processing" || item.status === "uploading"
      ? t("media.statusProcessingHint")
      : item.status === "failed"
        ? t(errorKey(item.error))
        : null;
  const lenTitle = values.title.length;
  const lenDesc = values.description.length;
  const left = (len: number, max: number) => (len >= max * 0.8 ? max - len : null);
  const titleLeft = left(lenTitle, TITLE_MAX);
  const descLeft = left(lenDesc, DESCRIPTION_MAX);
  const errorText = (e?: EditError) => (e ? t(e.key, e.params) : null);
  const draft = item.draft;

  return (
    <div>
      <div className="phead">
        <div className="ttl">
          <a
            className="iconbtn"
            href={`/admin/media?lang=${locale}`}
            aria-label={t("app.back")}
            data-tip={t("app.back")}
          >
            <Icon name="back" size={24} />
          </a>
          <h1>{t("media.editTitle")}</h1>
        </div>
        <div className="acts">
          {dirty && (
            <Pill kind="warn" icon="warning">
              {t("media.unsaved")}
            </Pill>
          )}
          {draft ? (
            <>
              <DraftPill t={t} />
              <button
                type="button"
                className="iconbtn danger"
                aria-label={t("ai.discard")}
                data-tip={t("ai.discard")}
                onClick={() => (setDeleteFailed(false), setAsk("discard"))}
              >
                <Icon name="trash" size={24} />
              </button>
            </>
          ) : (
            item.status === "ready" && (
              <a className="btn btn-secondary" href={`/p/${item.publicId}`}>
                <Icon name="externalLink" size={24} />
                {t("media.rowView")}
              </a>
            )
          )}
          <Button
            kind={draft ? "secondary" : "primary"}
            type="submit"
            form="edit-form"
            busy={saving}
            busyLabel={t("media.saving")}
          >
            <Icon name="floppy" size={24} />
            {t("media.save")}
          </Button>
          {draft && (
            <Button type="button" onClick={() => (setDeleteFailed(false), setAsk("publish"))}>
              <Icon name="worldUpload" size={24} />
              {t("ai.publish")}
            </Button>
          )}
        </div>
      </div>

      {draft && (
        <Notice kind="info">
          <p>{t("ai.editNote", { key: item.createdBy.tokenName ?? "–" })}</p>
        </Notice>
      )}

      <form id="edit-form" className="stack4" onSubmit={submit} noValidate>
        <div className="grid12">
          <div className="s5 stack4">
            <section className="panel flush" aria-labelledby="h-preview">
              <div className="panel-head">
                <h2 id="h-preview">{t("media.previewTitle")}</h2>
              </div>
              <div className="preview">
                <Preview t={t} item={item} files={files} title={title} />
              </div>
              {item.status === "failed" && canRetryProcessing(item.error) && (
                <div className="panel-foot">
                  <Button
                    kind="secondary"
                    busy={retrying}
                    busyLabel={t("media.retrying")}
                    type="button"
                    onClick={retry}
                  >
                    {t("media.retry")}
                  </Button>
                </div>
              )}
            </section>
            <section className="panel" aria-labelledby="h-file">
              <h2 className="panel-h" id="h-file">
                {t("media.metaTitle")}
              </h2>
              <div className="edit-status">
                <Chip kind={item.status} t={t} />
                {hint && <p className="help">{hint}</p>}
                {item.status !== "ready" && <p className="help">{t("visibility.notReadyNote")}</p>}
              </div>
              <ul className="meta-list">
                <li>{t(typeKey(item.type))}</li>
                {item.sizeBytes !== null && (
                  <li>{t("media.metaSize", { size: formatBytes(item.sizeBytes, locale) })}</li>
                )}
                {item.durationMs !== null && (
                  <li>{t("media.metaDuration", { duration: formatDuration(item.durationMs) })}</li>
                )}
                {item.width !== null && item.height !== null && (
                  <li>{t("media.metaDimensions", { width: item.width, height: item.height })}</li>
                )}
                <li>
                  <span suppressHydrationWarning>
                    {t("media.metaUploaded", { date: formatDate(item.createdAt, locale) })}
                  </span>
                </li>
              </ul>
            </section>
          </div>

          <div className="s7 stack4">
            {summary.length > 1 && (
              <Notice kind="danger">
                <p>{t("errors.summary", { count: summary.length })}</p>
                <ul>
                  {summary.map((f) => (
                    <li key={f}>
                      <a href={`#${f}`}>{`${t(FIELD_LABELS[f])}: ${errorText(errors[f])}`}</a>
                    </li>
                  ))}
                </ul>
              </Notice>
            )}

            <section className="panel stack4" aria-labelledby="h-details">
              <h2 className="panel-h" id="h-details">
                {t("edit.details")}
              </h2>
              <div className="field">
                <label htmlFor="title">{t("media.fieldTitle")}</label>
                <input
                  id="title"
                  name="title"
                  type="text"
                  value={values.title}
                  readOnly={saving}
                  aria-invalid={errors.title ? true : undefined}
                  aria-describedby={`title-help${errors.title ? " title-error" : ""}`}
                  onChange={(e) => change({ title: e.target.value })}
                  onBlur={blur("title")}
                />
                <p id="title-help" className="help">
                  {t("media.fieldTitleHelp", { max: TITLE_MAX })}
                  {titleLeft !== null && ` ${t("media.charsLeft", { count: titleLeft })}`}
                </p>
                <FieldError id="title" text={errorText(errors.title)} />
                <span className="visually-hidden" aria-live="polite">
                  {titleLeft !== null &&
                    t("media.charsLeft", { count: charsLeftAnnounce(titleLeft) })}
                </span>
              </div>

              <div className="field">
                <label htmlFor="description">{t("media.fieldDescription")}</label>
                <textarea
                  id="description"
                  name="description"
                  rows={12}
                  value={values.description}
                  readOnly={saving}
                  aria-invalid={errors.description ? true : undefined}
                  aria-describedby={`description-help${errors.description ? " description-error" : ""}`}
                  onChange={(e) => change({ description: e.target.value })}
                  onBlur={blur("description")}
                />
                <p id="description-help" className="help">
                  {t("media.fieldDescriptionHelp", { max: DESCRIPTION_MAX })}
                  {descLeft !== null && ` ${t("media.charsLeft", { count: descLeft })}`}
                </p>
                <FieldError id="description" text={errorText(errors.description)} />
                <span className="visually-hidden" aria-live="polite">
                  {descLeft !== null &&
                    t("media.charsLeft", { count: charsLeftAnnounce(descLeft) })}
                </span>
              </div>

              <TagInput
                locale={locale}
                value={values.tags}
                readOnly={saving}
                onChange={(tags) => change({ tags })}
              />

              {item.type === "podcast" && (
                <fieldset className="methods episode-fields">
                  <legend>{t("episode.legend")}</legend>
                  <p className="help">{t("episode.hint")}</p>
                  <div className="episode-numbers">
                    {(["season", "episode"] as const).map((f) => (
                      <div className="field" key={f}>
                        <label htmlFor={f}>
                          {t(f === "season" ? "episode.season" : "episode.episode")}
                        </label>
                        <input
                          id={f}
                          name={f}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={EPISODE_MAX}
                          step={1}
                          value={values[f]}
                          readOnly={saving}
                          aria-invalid={errors[f] ? true : undefined}
                          aria-describedby={`episode-number-help${errors[f] ? ` ${f}-error` : ""}`}
                          onChange={(e) =>
                            change(
                              f === "season"
                                ? { season: e.target.value }
                                : { episode: e.target.value },
                            )
                          }
                          onBlur={blur(f)}
                        />
                        <FieldError id={f} text={errorText(errors[f])} />
                      </div>
                    ))}
                  </div>
                  <p id="episode-number-help" className="help">
                    {t("episode.numberHelp")}
                  </p>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={values.explicit}
                      aria-describedby="episode-explicit-help"
                      disabled={saving}
                      onChange={(e) => change({ explicit: e.target.checked })}
                    />
                    <span>{t("episode.explicit")}</span>
                  </label>
                  <p id="episode-explicit-help" className="help">
                    {t("episode.explicitHelp")}
                  </p>
                </fieldset>
              )}
            </section>

            {hasPoster(item.type) && (
              <PosterPanel
                locale={locale}
                csrf={csrf}
                item={{ ...item, type: item.type }}
                files={files}
                onSay={say}
                onChange={({ files: next, ...rest }) => {
                  setItem((p) => ({ ...p, ...rest, previewUrl: rest.previewUrl ?? p.previewUrl }));
                  setFiles(next);
                }}
              />
            )}
          </div>
        </div>

        <section className="panel stack4" aria-labelledby="h-vis">
          <h2 className="panel-h" id="h-vis">
            {t("visibility.legend")}
          </h2>
          <div className="choices" role="radiogroup" aria-labelledby="h-vis">
            {VISIBILITIES.map((v) => (
              <label key={v} className="choice">
                <input
                  type="radio"
                  name="visibility"
                  value={v}
                  checked={values.visibility === v}
                  aria-describedby={`vis-help-${v}`}
                  aria-controls={
                    v === "password" && values.visibility === "password" ? "password" : undefined
                  }
                  onChange={() =>
                    change({ visibility: v, password: v === "password" ? values.password : "" })
                  }
                />
                <Icon name={VIS_ICON[v]} size={24} />
                <b>{t(visibilityKey(v))}</b>
                <small id={`vis-help-${v}`}>{t(visibilityHelpKey(v)).split(".")[0]}.</small>
              </label>
            ))}
          </div>
          {values.visibility === "password" && (
            <Field
              t={t}
              id="password"
              type="password"
              label={
                item.hasPassword && item.visibility === "password"
                  ? t("visibility.passwordChange")
                  : t("visibility.passwordLabel")
              }
              help={t("visibility.passwordFieldHelp")}
              value={values.password}
              readOnly={saving}
              autoComplete="new-password"
              error={errors.password?.key}
              onChange={(password) => change({ password })}
              onBlur={blur("password")}
            />
          )}
          {values.visibility !== item.visibility &&
            isRestrictive(item.visibility, values.visibility) && (
              <div role="status">
                <Notice kind="warning">{t("visibility.changedNote")}</Notice>
              </div>
            )}
          {showLink && (
            <CopyField
              locale={locale}
              label={t("visibility.linkLabel")}
              value={link}
              copyLabel={t("visibility.copyLink")}
            />
          )}
        </section>

        {saveFailed && <Notice kind="danger">{t("media.saveError")}</Notice>}
        {saved && !dirty && <Notice kind="success">{t("media.saved")}</Notice>}
        {dirty && (
          <div>
            <Button
              kind="secondary"
              type="button"
              onClick={() => {
                setValues(editValuesOf(item));
                setErrors({});
                setSummary([]);
              }}
            >
              {t("media.discard")}
            </Button>
          </div>
        )}
      </form>

      <StatsPanel locale={locale} scope="media" mediaId={item.id} type={item.type} />

      <section className="panel danger-zone stack4" aria-labelledby="h-danger">
        <h2 className="panel-h" id="h-danger">
          {t("edit.dangerTitle")}
        </h2>
        <p className="help">{t("edit.dangerBody")}</p>
        <div>
          <button
            type="button"
            className="btn btn-danger outline"
            onClick={() => (setDeleteFailed(false), setAsk("delete"))}
          >
            <Icon name="trash" size={24} />
            {t("media.deleteConfirm")}
          </button>
        </div>
      </section>

      <DeleteDialog
        t={t}
        scope={ask === "delete" || ask === null ? "media" : ask}
        open={ask !== null}
        title={title}
        busy={deleting}
        failed={deleteFailed}
        onCancel={() => setAsk(null)}
        onConfirm={confirm}
      />
      {toast}
    </div>
  );
}

const VIS_ICON = { public: "world", unlisted: "link", password: "key", private: "lock" } as const;

/** Vorschau nur mit nativen Controls: kein Autoplay, kein Loop, nichts lädt vor dem Klick. */
function Preview({
  t,
  item,
  files,
  title,
}: {
  t: T;
  item: MediaItem;
  files: MediaFile[];
  title: string;
}) {
  const [broken, setBroken] = useState(false);
  const url = (v: string) => {
    const f = files.find((x) => x.variant === v);
    return f ? relUrl(f.url) : undefined;
  };
  if (item.status !== "ready")
    return (
      <div className="preview-empty">
        <Chip kind={item.status} t={t} />
        <p className="help">
          {item.status === "failed" ? t(errorKey(item.error)) : t("media.statusProcessingHint")}
        </p>
      </div>
    );
  const label = t("player.label", { title, type: t(typeKey(item.type)) });
  const onError = () => setBroken(true);
  let medium;
  if (item.type === "image") {
    const src = url("display") ?? url("original");
    medium = src ? (
      <img
        className="preview-media"
        src={src}
        alt={title}
        width={item.width ?? undefined}
        height={item.height ?? undefined}
      />
    ) : (
      <p className="help">{t("media.noThumb")}</p>
    );
  } else if (item.type === "podcast") {
    const cover = url("cover");
    medium = (
      <>
        {cover && (
          <img className="preview-cover" src={cover} alt={t("player.coverAlt", { title })} />
        )}
        <audio controls preload="none" src={url("web")} aria-label={label} onError={onError}>
          {t("player.unsupported")}
        </audio>
      </>
    );
  } else {
    medium = (
      <video
        className={`preview-media preview-${item.type}`}
        controls
        preload="none"
        playsInline
        poster={url("poster")}
        src={url("web")}
        aria-label={label}
        width={item.width ?? undefined}
        height={item.height ?? undefined}
        onError={onError}
      >
        {t("player.unsupported")}
      </video>
    );
  }
  return (
    <div>
      {medium}
      {broken && (
        <Notice kind="danger">
          <p>{t("player.error")}</p>
          <p>{t("player.errorBody")}</p>
          <button type="button" className="link-btn" onClick={() => location.reload()}>
            {t("player.reload")}
          </button>
        </Notice>
      )}
    </div>
  );
}
