import { useEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import type { CollectionRow } from "../lib/collections.ts";
import { formatDate } from "../lib/format.ts";
import { Chip, DeleteDialog } from "./MediaParts.tsx";
import { Notice } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  /** Vom Server geladen; null, wenn der Abruf dort scheiterte. */
  initial: CollectionRow[] | null;
  /** Kommt von der Weiterleitung nach dem Löschen auf der Bearbeiten-Seite. */
  deleted?: boolean;
};

export default function CollectionList({ locale, csrf, initial, deleted }: Props) {
  const t = createT(locale);
  const [items, setItems] = useState<CollectionRow[]>(initial ?? []);
  const [failed, setFailed] = useState(initial === null);
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [target, setTarget] = useState<CollectionRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [flash, setFlash] = useState(deleted === true);
  const flashRef = useRef<HTMLDivElement>(null);

  const q = `?lang=${locale}`;
  const expired = () => location.assign(`/login?lang=${locale}&status=expired`);
  const titleOf = (c: CollectionRow) => c.title || t("media.untitled");

  // Ladehinweis erst nach 300 ms: kurze Abfragen flackern nicht.
  useEffect(() => {
    if (!loading) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), 300);
    return () => clearTimeout(timer);
  }, [loading]);
  useEffect(() => {
    if (flash) flashRef.current?.focus();
  }, [flash]);

  async function reload() {
    setLoading(true);
    setFailed(false);
    const r = await post<{ items: CollectionRow[] }>(
      "/api/collections",
      undefined,
      undefined,
      "GET",
    );
    setLoading(false);
    if (r.status === 401) return expired();
    if (r.status === 200) setItems(r.data.items);
    else setFailed(true);
  }

  async function confirmDelete() {
    if (!target || deleting) return;
    setDeleting(true);
    setDeleteFailed(false);
    const r = await post(`/api/collections/${target.id}`, undefined, csrf, "DELETE");
    setDeleting(false);
    if (r.status === 401) return expired();
    if (r.status !== 204 && r.status !== 404) return setDeleteFailed(true); // 404: schon weg, auch gut
    const id = target.id;
    setTarget(null);
    setItems((p) => p.filter((c) => c.id !== id));
    setFlash(true);
    flashRef.current?.focus();
  }

  return (
    <div aria-busy={loading || undefined}>
      <p>
        <a className="btn btn-primary" href={`/admin/collections/new${q}`}>
          {t("collection.newButton")}
        </a>
      </p>
      {flash && (
        <div ref={flashRef} tabIndex={-1}>
          <Notice kind="success">{t("collection.deleted")}</Notice>
        </div>
      )}
      <h2>{t("collection.listLabel")}</h2>
      {slow && <p role="status">{t("collection.loading")}</p>}
      {failed && (
        <Notice kind="danger">
          <p>{t("collection.loadError")}</p>
          <button type="button" className="link-btn" onClick={reload}>
            {t("app.retry")}
          </button>
        </Notice>
      )}
      {!failed && !loading && items.length === 0 && (
        <div className="empty">
          <h3>{t("collection.emptyTitle")}</h3>
          <p>{t("collection.emptyBody")}</p>
          <a className="text-link" href={`/admin/collections/new${q}`}>
            {t("collection.newButton")}
          </a>
        </div>
      )}
      {items.length > 0 && (
        <table className="media-table" role="table">
          <thead role="rowgroup" className="media-head">
            <tr role="row">
              {(["colTitle", "colVisibility", "colDate", "colActions"] as const).map((k) => (
                <th key={k} role="columnheader" scope="col">
                  {t(`media.${k}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {items.map((c) => (
              <tr key={c.id} role="row">
                <td role="cell">
                  <a
                    href={`/admin/collections/${c.id}${q}`}
                    className={`collection-title${c.title ? "" : " muted"}`}
                  >
                    {titleOf(c)}
                  </a>
                </td>
                <td role="cell" data-label={t("media.colVisibility")}>
                  <Chip kind={c.visibility} t={t} />
                </td>
                <td role="cell" data-label={t("media.colDate")}>
                  <time dateTime={c.updatedAt} suppressHydrationWarning>
                    {formatDate(c.updatedAt, locale)}
                  </time>
                </td>
                <td role="cell">
                  <div className="row-actions">
                    <a
                      className="text-link"
                      href={`/admin/collections/${c.id}${q}`}
                      aria-label={t("collection.editAria", { title: titleOf(c) })}
                    >
                      {t("media.rowEdit")}
                    </a>
                    {c.visibility !== "private" && (
                      <a
                        className="text-link"
                        href={`/c/${c.publicId}`}
                        aria-label={t("collection.viewAria", { title: titleOf(c) })}
                      >
                        {t("media.rowView")}
                      </a>
                    )}
                    <button
                      type="button"
                      className="link-btn"
                      aria-label={t("collection.deleteAria", { title: titleOf(c) })}
                      onClick={() => {
                        setDeleteFailed(false);
                        setTarget(c);
                      }}
                    >
                      {t("media.rowDelete")}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <DeleteDialog
        t={t}
        scope="collection"
        open={target !== null}
        title={target ? titleOf(target) : ""}
        busy={deleting}
        failed={deleteFailed}
        onCancel={() => setTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
