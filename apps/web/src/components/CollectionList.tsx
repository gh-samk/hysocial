import { useEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import type { CollectionRow } from "../lib/collections.ts";
import { relUrl } from "../lib/media.ts";
import { Chip, DeleteDialog } from "./MediaParts.tsx";
import { Icon, IconBtn, IconLink, Notice } from "./ui.tsx";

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
      <div className="phead">
        <div className="ttl">
          <h1>
            <Icon name="folders" size={24} />
            {t("adminNav.collections")}
          </h1>
        </div>
        <div className="acts">
          <a className="btn btn-primary" href={`/admin/collections/new${q}`}>
            <Icon name="folderPlus" size={24} />
            {t("collection.newButton")}
          </a>
        </div>
      </div>
      {flash && (
        <div ref={flashRef} tabIndex={-1}>
          <Notice kind="success">{t("collection.deleted")}</Notice>
        </div>
      )}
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
          <Icon name="folders" size={24} />
          <h2>{t("collection.emptyTitle")}</h2>
          <p>{t("collection.emptyBody")}</p>
          <a className="btn btn-primary" href={`/admin/collections/new${q}`}>
            <Icon name="folderPlus" size={24} />
            {t("collection.newButton")}
          </a>
        </div>
      )}
      {items.length > 0 && (
        <ul className="coll-admin" aria-label={t("collection.listLabel")}>
          {items.map((c) => (
            <li key={c.id} className="cadmin">
              <div className="mos" aria-hidden="true">
                {[0, 1, 2, 3].map((n) =>
                  c.covers?.[n] ? (
                    <img
                      key={n}
                      src={relUrl(c.covers[n]!)}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  ) : (
                    <span key={n} className="th" />
                  ),
                )}
              </div>
              <div>
                <h2 className={c.title ? undefined : "muted"}>{titleOf(c)}</h2>
                <p className="muted xs">{t("collection.itemCount", { n: c.itemCount })}</p>
              </div>
              <div className="foot">
                <Chip kind={c.visibility} t={t} />
                <div className="rowacts">
                  <IconLink
                    icon="pencil"
                    label={t("collection.editAria", { title: titleOf(c) })}
                    href={`/admin/collections/${c.id}${q}`}
                  />
                  <IconLink
                    icon="externalLink"
                    label={t("collection.viewAria", { title: titleOf(c) })}
                    href={`/c/${c.publicId}`}
                    disabled={c.visibility === "private"}
                  />
                  <IconBtn
                    icon="trash"
                    danger
                    label={t("collection.deleteAria", { title: titleOf(c) })}
                    onClick={() => {
                      setDeleteFailed(false);
                      setTarget(c);
                    }}
                  />
                </div>
              </div>
            </li>
          ))}
          <li>
            <a className="cadmin add" href={`/admin/collections/new${q}`}>
              <Icon name="folderPlus" size={24} />
              <b>{t("collection.newButton")}</b>
              <span className="muted xs">{t("collection.emptyBody")}</span>
            </a>
          </li>
        </ul>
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
