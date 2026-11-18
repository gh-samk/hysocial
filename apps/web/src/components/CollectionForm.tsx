import { useEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import {
  COLLECTION_DESCRIPTION_MAX,
  COLLECTION_TITLE_MAX,
  COLLECTION_VISIBILITIES,
  MAX_ITEMS,
  addItems,
  hiddenFromVisitors,
  move,
  sameOrder,
  validateCollection,
  type CollectionDetail,
  type CollectionField,
  type CollectionItem,
  type CollectionRow,
} from "../lib/collections.ts";
import {
  isRestrictive,
  relUrl,
  typeKey,
  visibilityKey,
  type MediaItem,
  type Visibility,
} from "../lib/media.ts";
import { collectionFeedPath } from "../lib/share.ts";
import CopyField from "./CopyField.tsx";
import MediaPicker from "./MediaPicker.tsx";
import { Chip, DeleteDialog } from "./MediaParts.tsx";
import { Button, Icon, Notice, TextField } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  /** Beim Bearbeiten die Sammlung vom Server; ohne sie legt das Formular eine neue an. */
  collection?: CollectionDetail;
  /** Ursprung ohne Pfad (APP_URL) für Link und Feed-Adresse. */
  origin: string;
  /** Kommt von der Weiterleitung nach dem Anlegen. */
  created?: boolean;
};

type Fields = { title: string; description: string; visibility: Visibility };
const FIELD_IDS: CollectionField[] = ["title", "description"];

export default function CollectionForm({ locale, csrf, collection, origin, created }: Props) {
  const t = createT(locale);
  const start: Fields = {
    title: collection?.title ?? "",
    description: collection?.description ?? "",
    visibility: collection?.visibility ?? "private",
  };
  const [id, setId] = useState(collection?.id);
  const [publicId, setPublicId] = useState(collection?.publicId);
  const [base, setBase] = useState(start);
  const [baseItems, setBaseItems] = useState<CollectionItem[]>(collection?.items ?? []);
  const [values, setValues] = useState(start);
  const [items, setItems] = useState<CollectionItem[]>(collection?.items ?? []);
  const [errors, setErrors] = useState<ReturnType<typeof validateCollection>>({});
  const [summary, setSummary] = useState<CollectionField[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [gone, setGone] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [movedId, setMovedId] = useState<string | null>(null);
  const [focusReq, setFocusReq] = useState<{ id: string } | null>(null);
  const leaving = useRef(false);

  const expired = () => {
    leaving.current = true;
    location.assign(`/login?lang=${locale}&status=expired`);
  };
  const titleOf = (i: CollectionItem) => i.title || t("media.untitled");
  const fieldsDirty = (["title", "description", "visibility"] as const).some(
    (k) => values[k] !== base[k],
  );
  const dirty = fieldsDirty || !sameOrder(items, baseItems);
  const full = items.length >= MAX_ITEMS;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (!leaving.current) e.preventDefault(); // der Browser zeigt seinen eigenen Text
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // Fokus nach dem Umhängen im DOM erneut setzen (verschobene Zeilen verlieren ihn sonst)
  useEffect(() => {
    if (focusReq) document.getElementById(focusReq.id)?.focus();
  }, [focusReq]);

  function change(patch: Partial<Fields>) {
    const next = { ...values, ...patch };
    setValues(next);
    setSaved(false);
    // Fehler verschwinden beim Korrigieren, neue entstehen erst beim Verlassen des Feldes (blur)
    const fresh = validateCollection(next);
    setErrors((e) =>
      Object.fromEntries(Object.entries(e).filter(([k]) => fresh[k as CollectionField])),
    );
    setSummary((s) => s.filter((k) => fresh[k]));
  }
  const blur = (field: CollectionField) => () =>
    setErrors((e) => ({ ...e, [field]: validateCollection(values)[field] }));

  // ---------- Beiträge ----------

  function shift(index: number, dir: -1 | 1) {
    if (saving) return;
    const item = items[index]!;
    const r = move(items, index, dir);
    if (r.list === items) return setAnnounce(t(dir < 0 ? "collection.first" : "collection.last"));
    setItems(r.list);
    setMovedId(item.id);
    setSaved(false);
    setAnnounce(
      t("collection.moved", { title: titleOf(item), position: r.index + 1, total: items.length }),
    );
    setFocusReq({ id: `${dir < 0 ? "up" : "down"}-${item.id}` });
  }

  function remove(index: number) {
    if (saving) return;
    const item = items[index]!;
    const next = items[index + 1] ?? items[index - 1];
    setItems(items.filter((i) => i.id !== item.id));
    setMovedId(null);
    setSaved(false);
    setAnnounce(t("collection.removed", { title: titleOf(item) }));
    setFocusReq({ id: next ? `rm-${next.id}` : "add-btn" });
  }

  function add(picked: MediaItem[]) {
    const r = addItems(items, picked);
    setPickerOpen(false);
    if (!r.added.length) return;
    setItems(r.list);
    setMovedId(null);
    setSaved(false);
    setAnnounce(
      r.added.length === 1
        ? t("collection.addedOne")
        : t("collection.added", { count: r.added.length }),
    );
    setFocusReq({ id: `row-${r.added[0]!.id}` });
  }

  // ---------- Speichern: Felder (POST/PATCH), dann Reihenfolge (PUT) ----------

  async function submit(e: React.SubmitEvent) {
    e.preventDefault();
    if (saving) return;
    setSaveFailed(false);
    const found = validateCollection(values);
    setErrors(found);
    const fields = FIELD_IDS.filter((f) => found[f]);
    setSummary(fields);
    if (fields.length) return void document.getElementById(fields[0]!)?.focus();
    setSaving(true);
    const body = {
      title: values.title,
      description: values.description,
      visibility: values.visibility,
    };
    const r1 = id
      ? await post<CollectionRow>(`/api/collections/${id}`, body, csrf, "PATCH")
      : await post<CollectionRow>("/api/collections", body, csrf);
    if (r1.status === 401) return expired();
    if (r1.status === 404) return (setSaving(false), setGone(true));
    if (r1.status !== 200 && r1.status !== 201) return (setSaving(false), setSaveFailed(true));
    // Felder sind gespeichert, auch wenn die Reihenfolge danach scheitert
    const row = r1.data;
    setId(row.id);
    setPublicId(row.publicId);
    const fieldsNow = {
      title: row.title,
      description: row.description,
      visibility: row.visibility,
    };
    setBase(fieldsNow);
    setValues(fieldsNow);
    if (!sameOrder(items, baseItems)) {
      const r2 = await post(
        `/api/collections/${row.id}/items`,
        { mediaIds: items.map((i) => i.id) },
        csrf,
        "PUT",
      );
      if (r2.status === 401) return expired();
      if (r2.status !== 200) return (setSaving(false), setSaveFailed(true));
      setBaseItems(items);
    }
    if (!collection) {
      leaving.current = true;
      return location.assign(`/admin/collections/${row.id}?created=1&lang=${locale}`);
    }
    setSaving(false);
    setSaved(true);
    setMovedId(null);
  }

  async function confirmDelete() {
    if (deleting || !id) return;
    setDeleting(true);
    setDeleteFailed(false);
    const r = await post(`/api/collections/${id}`, undefined, csrf, "DELETE");
    if (r.status === 401) return expired();
    if (r.status === 204 || r.status === 404) {
      leaving.current = true;
      return location.assign(`/admin/collections?deleted=1&lang=${locale}`);
    }
    setDeleting(false);
    setDeleteFailed(true);
  }

  const errorLabels = {
    title: t("collection.fieldTitle"),
    description: t("collection.fieldDescription"),
  };
  const showLinks = id && publicId && base.visibility !== "private";

  return gone ? (
    <div>
      <h2>{t("collection.notFoundTitle")}</h2>
      <p>{t("collection.notFoundBody")}</p>
      <a className="text-link" href={`/admin/collections?lang=${locale}`}>
        {t("collection.notFoundLink")}
      </a>
    </div>
  ) : (
    <div className="collection-form">
      {created && !dirty && <Notice kind="success">{t("collection.created")}</Notice>}
      <form onSubmit={submit} noValidate>
        <div className="collection-fields">
          {summary.length > 1 && (
            <Notice kind="danger">
              <p>{t("errors.summary", { count: summary.length })}</p>
              <ul>
                {summary.map((f) => (
                  <li key={f}>
                    <a
                      href={`#${f}`}
                    >{`${errorLabels[f]}: ${errors[f] ? t(errors[f].key, errors[f].params) : ""}`}</a>
                  </li>
                ))}
              </ul>
            </Notice>
          )}
          <TextField
            t={t}
            id="title"
            label={t("collection.fieldTitle")}
            required
            value={values.title}
            max={COLLECTION_TITLE_MAX}
            help={t("collection.fieldTitleHelp", { max: COLLECTION_TITLE_MAX })}
            readOnly={saving}
            error={errors.title}
            onChange={(title) => change({ title })}
            onBlur={blur("title")}
          />
          <TextField
            t={t}
            id="description"
            label={t("collection.fieldDescription")}
            rows={4}
            value={values.description}
            max={COLLECTION_DESCRIPTION_MAX}
            help={t("collection.fieldDescriptionHelp", { max: COLLECTION_DESCRIPTION_MAX })}
            readOnly={saving}
            error={errors.description}
            onChange={(description) => change({ description })}
            onBlur={blur("description")}
          />
          <fieldset className="methods">
            <legend>{t("collection.visLegend")}</legend>
            {COLLECTION_VISIBILITIES.map((v) => {
              const help = {
                public: "collection.visPublicHelp",
                unlisted: "collection.visUnlistedHelp",
                private: "collection.visPrivateHelp",
              } as const;
              return (
                <label key={v} className="radio-card">
                  <input
                    type="radio"
                    name="visibility"
                    value={v}
                    checked={values.visibility === v}
                    aria-describedby={`vis-help-${v}`}
                    onChange={() => !saving && change({ visibility: v })}
                  />
                  <span>
                    <strong>{t(visibilityKey(v))}</strong>
                    <span id={`vis-help-${v}`} className="help">
                      {t(help[v])}
                    </span>
                  </span>
                </label>
              );
            })}
            <p className="help">{t("collection.noPasswordNote")}</p>
            {values.visibility !== base.visibility &&
              isRestrictive(base.visibility, values.visibility) && (
                <div role="status">
                  <Notice kind="warning">{t("visibility.changedNote")}</Notice>
                </div>
              )}
          </fieldset>
        </div>

        <section className="order-section" aria-labelledby="items-title">
          <h2 id="items-title">{t("collection.itemsTitle")}</h2>
          <p id="items-help" className="help">
            {t("collection.itemsHelp")}
          </p>
          <button
            id="add-btn"
            type="button"
            className="btn btn-secondary"
            aria-disabled={full || saving || undefined}
            onClick={() => !full && !saving && setPickerOpen(true)}
          >
            {t("collection.addButton")}
          </button>
          {full && <p className="help">{t("collection.limit", { max: MAX_ITEMS })}</p>}
          {items.length === 0 ? (
            <p className="empty">{t("collection.itemsEmpty")}</p>
          ) : (
            <ol className="order-list" aria-label={t("collection.itemsListLabel")}>
              {items.map((it, i) => (
                <li
                  key={it.id}
                  id={`row-${it.id}`}
                  tabIndex={-1}
                  className={`order-row${movedId === it.id ? " order-moved" : ""}`}
                >
                  <span className="order-pos">
                    <span className="visually-hidden">{t("collection.itemPosition")}</span>
                    <span aria-hidden="true">{i + 1}</span>
                  </span>
                  <span className="media-thumb order-thumb">
                    {it.previewUrl && (
                      <img src={relUrl(it.previewUrl)} alt="" loading="lazy" decoding="async" />
                    )}
                  </span>
                  <span className="order-main">
                    <span className={`order-title${it.title ? "" : " muted"}`}>{titleOf(it)}</span>
                    <span className="order-meta">
                      <span className="help">{t(typeKey(it.type))}</span>
                      <Chip kind={it.visibility} t={t} />
                    </span>
                    {hiddenFromVisitors(values.visibility, it) && (
                      <span className="order-hidden">
                        <Icon name="warning" size={16} />
                        {t("collection.itemHidden")}
                      </span>
                    )}
                  </span>
                  <span className="order-actions">
                    <button
                      id={`up-${it.id}`}
                      type="button"
                      className="icon-btn"
                      aria-label={t("collection.moveUpAria", { title: titleOf(it) })}
                      aria-disabled={i === 0 || saving || undefined}
                      onClick={() => shift(i, -1)}
                    >
                      <Icon name="up" />
                    </button>
                    <button
                      id={`down-${it.id}`}
                      type="button"
                      className="icon-btn"
                      aria-label={t("collection.moveDownAria", { title: titleOf(it) })}
                      aria-disabled={i === items.length - 1 || saving || undefined}
                      onClick={() => shift(i, 1)}
                    >
                      <Icon name="down" />
                    </button>
                    <button
                      id={`rm-${it.id}`}
                      type="button"
                      className="link-btn"
                      aria-label={t("collection.removeAria", { title: titleOf(it) })}
                      aria-disabled={saving || undefined}
                      onClick={() => remove(i)}
                    >
                      {t("collection.remove")}
                    </button>
                  </span>
                </li>
              ))}
            </ol>
          )}
          <span className="visually-hidden" aria-live="polite">
            {announce}
          </span>
        </section>

        <div className="collection-fields">
          {showLinks && (
            <>
              <CopyField
                locale={locale}
                label={t("collection.linkLabel")}
                value={`${origin}/c/${publicId}`}
                copyLabel={t("share.copy")}
                copyAria={t("share.copyAria", { what: t("collection.linkLabel") })}
              />
              {base.visibility === "public" ? (
                <CopyField
                  locale={locale}
                  label={t("collection.feedLabel")}
                  value={`${origin}${collectionFeedPath(publicId)}`}
                  copyLabel={t("share.copy")}
                  copyAria={t("share.copyAria", { what: t("collection.feedLabel") })}
                />
              ) : (
                <p className="help">{t("collection.feedOnlyPublic")}</p>
              )}
            </>
          )}
          {dirty && <p className="help">{t("media.unsaved")}</p>}
          {saveFailed && <Notice kind="danger">{t("collection.saveError")}</Notice>}
          {saved && !dirty && <Notice kind="success">{t("collection.saved")}</Notice>}
          <div className="actions">
            <Button type="submit" busy={saving} busyLabel={t("collection.saving")}>
              {t("collection.save")}
            </Button>
            {dirty && (
              <Button
                kind="secondary"
                type="button"
                onClick={() => {
                  setValues(base);
                  setItems(baseItems);
                  setErrors({});
                  setSummary([]);
                  setMovedId(null);
                }}
              >
                {t("media.discard")}
              </Button>
            )}
          </div>
        </div>
      </form>

      {id && (
        <div className="danger-zone">
          <button
            type="button"
            className="btn btn-secondary btn-danger-outline"
            onClick={() => {
              setDeleteFailed(false);
              setDeleteOpen(true);
            }}
          >
            {t("collection.delete")}
          </button>
        </div>
      )}

      <MediaPicker
        locale={locale}
        open={pickerOpen}
        mode="multi"
        title={t("collection.addTitle")}
        query={{}}
        disabledIds={items.map((i) => i.id)}
        confirmLabel={t("collection.addConfirm")}
        onConfirm={add}
        onCancel={() => setPickerOpen(false)}
      />
      <DeleteDialog
        t={t}
        scope="collection"
        open={deleteOpen}
        title={values.title || base.title}
        busy={deleting}
        failed={deleteFailed}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
