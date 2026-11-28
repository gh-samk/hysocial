import { useRef } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { SEARCH_MAX_LENGTH, tagPath } from "../lib/public.ts";
import { Icon } from "./ui.tsx";

/** Lupe in der Kopfzeile (unter 1200 px); öffnet ein Vollbild-Overlay mit Suchfeld und Tags. Enter sendet, es gibt keinen Button. */
export default function SearchOverlay({
  locale,
  tags,
  row,
}: {
  locale: Locale;
  tags: string[];
  /** Als Zeile (Seite "Mehr") statt als Symbol in der Kopfzeile. */
  row?: boolean;
}) {
  const t = createT(locale);
  const dlg = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={row ? "navcard" : "iconbtn"}
        aria-haspopup="dialog"
        aria-label={row ? undefined : t("search.title")}
        onClick={() => {
          dlg.current?.showModal();
          input.current?.focus();
        }}
      >
        <Icon name="search" size={24} />
        {row && t("search.title")}
        {row && <Icon name="chevronRight" size={24} />}
      </button>
      <dialog ref={dlg} className="searchdlg" aria-label={t("search.title")}>
        <form className="searchdlg-head" role="search" method="get" action="/search">
          <input type="hidden" name="lang" value={locale} />
          <div className="input-wrap">
            <Icon name="search" size={24} />
            <input
              ref={input}
              className="input"
              type="search"
              name="q"
              maxLength={SEARCH_MAX_LENGTH}
              placeholder={t("topbar.searchPlaceholder")}
              aria-label={t("search.label")}
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <button
            type="button"
            className="iconbtn"
            aria-label={t("shell.close")}
            onClick={() => dlg.current?.close()}
          >
            <Icon name="close" size={24} />
          </button>
        </form>
        {tags.length > 0 && (
          <section>
            <h2 className="h-sec">
              <Icon name="tag" size={24} />
              {t("shell.tagsHeading")}
            </h2>
            <ul className="tagpills">
              {tags.map((tag) => (
                <li key={tag}>
                  <a className="tagpill" href={`${tagPath(tag)}?lang=${locale}`}>
                    #{tag}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </dialog>
    </>
  );
}
