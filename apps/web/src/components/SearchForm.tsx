import { createT, type Locale } from "@hysocial/i18n";
import { SEARCH_MAX_LENGTH, SEARCH_MAX_WORDS, type SearchState } from "../lib/public.ts";
import { Notice } from "./ui.tsx";

type Props = {
  locale: Locale;
  q: string;
  state: SearchState;
  truncated: boolean;
  /** Adresse für "Erneut versuchen" (gleiche Suche). */
  retryHref: string;
};

const NOTE_ID = "search-note";

/**
 * Suchformular (GET, ohne JS nutzbar) und Zustandsmeldungen. q kommt ungeprüft aus der URL und steht in
 * Attribut und Text: React escaped beides. data-focus-first setzt den Fokus nach dem Laden (Base.astro).
 */
export default function SearchForm({ locale, q, state, truncated, retryHref }: Props) {
  const t = createT(locale);
  const noTerms = state === "noTerms";
  return (
    <>
      <h1 tabIndex={-1} data-focus-first={state === "idle" || undefined}>
        {t("search.title")}
      </h1>
      <p className="public-intro">{t("search.intro")}</p>
      <form
        className="search-form"
        role="search"
        method="get"
        action="/search"
        aria-label={t("search.formLabel")}
      >
        <input type="hidden" name="lang" value={locale} />
        <label htmlFor="search-q">{t("search.label")}</label>
        <div className="search-row">
          <input
            id="search-q"
            type="search"
            name="q"
            defaultValue={q}
            maxLength={SEARCH_MAX_LENGTH}
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={noTerms || undefined}
            aria-describedby={noTerms ? NOTE_ID : undefined}
          />
          <button className="btn btn-primary" type="submit">
            {t("search.submit")}
          </button>
        </div>
        <p className="help">{t("search.hint", { max: SEARCH_MAX_WORDS })}</p>
      </form>
      {noTerms && (
        <div id={NOTE_ID} tabIndex={-1} data-focus-first>
          <Notice kind="warning">
            <p>{t("search.noTerms")}</p>
          </Notice>
        </div>
      )}
      {state === "error" && (
        <div role="alert" tabIndex={-1} data-focus-first>
          <Notice kind="danger">
            <p>{t("search.error")}</p>
            <a className="text-link" href={retryHref}>
              {t("app.retry")}
            </a>
          </Notice>
        </div>
      )}
      {state === "rateLimited" && (
        <div role="alert" tabIndex={-1} data-focus-first>
          <Notice kind="warning">
            <p>{t("search.rateLimited")}</p>
          </Notice>
        </div>
      )}
      {state === "empty" && (
        <div className="empty">
          <h2 tabIndex={-1} data-focus-first>
            {t("search.emptyTitle")}
          </h2>
          <p>{t("search.emptyBody", { query: q })}</p>
        </div>
      )}
      {state === "results" && (
        <>
          {truncated && (
            <div role="status">
              <Notice kind="warning">
                <p>{t("search.truncated", { max: SEARCH_MAX_WORDS })}</p>
              </Notice>
            </div>
          )}
          <h2 id="results" className="wrap-anywhere" tabIndex={-1} data-focus-first>
            {t("search.resultsFor", { query: q })}
          </h2>
        </>
      )}
    </>
  );
}
