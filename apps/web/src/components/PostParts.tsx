import { createT, type Locale } from "@hysocial/i18n";
import { formatNoteTime } from "../lib/format.ts";
import type { MediaType } from "../lib/media.ts";
import { tagPath } from "../lib/public.ts";
import type { EmbedPolicy } from "../lib/share.ts";
import ShareButton from "./ShareButton.tsx";
import { Icon } from "./ui.tsx";

/** Was jede Beitragskarte aus der Seite braucht. */
export type PostCtx = {
  locale: Locale;
  /** Angemeldete Inhaberin: Bearbeiten-Knopf in der Aktionszeile. */
  owner: boolean;
  /** Ursprung für Links und Einbetten (appOrigin). */
  origin: string;
  embedPolicy: EmbedPolicy;
  /** Beitrag mit Passwort (oder privat): Teilen zeigt "Einbetten" gesperrt mit Hinweis. */
  restricted?: boolean;
};

export const postUrl = (ctx: PostCtx, id: string, note = false) =>
  `${ctx.origin}/${note ? "n" : "p"}/${id}`;

export function Tags({ locale, tags }: { locale: Locale; tags: string[] }) {
  if (tags.length === 0) return null;
  return (
    <p className="tags">
      {tags.map((tag) => (
        <a className="tag" key={tag} href={`${tagPath(tag)}?lang=${locale}`}>
          #{tag}
        </a>
      ))}
    </p>
  );
}

/**
 * Aktionszeile (P3): 48 px, Datum mit Uhrzeit links, rechtsbündig Bearbeiten (nur Inhaberin), Info, Teilen.
 * Immer direkt unter dem Text, Teilen immer ganz rechts auf derselben Achse.
 */
export function ActionRow({
  ctx,
  id,
  date,
  title,
  type,
  ratio,
  onInfo,
}: {
  ctx: PostCtx;
  id: string;
  date: string;
  /** Titel (Beitrag) oder Text (Tweet) für Beschriftungen und Teilen. */
  title: string;
  type: MediaType | "note";
  ratio?: number | null;
  onInfo?: () => void;
}) {
  const { locale } = ctx;
  const t = createT(locale);
  const note = type === "note";
  return (
    <div className="actionrow">
      <time dateTime={date}>{formatNoteTime(date, locale)}</time>
      <div className="acts">
        {ctx.owner && (
          <a
            className="iconbtn"
            href={note ? `/admin/notes?lang=${locale}` : `/admin/media/${id}?lang=${locale}`}
            data-tip={t("media.rowEdit")}
            aria-label={t("media.editAria", { title })}
          >
            <Icon name="pencil" size={24} />
          </a>
        )}
        {onInfo && (
          <button
            type="button"
            className="iconbtn"
            data-tip={t("stream.info")}
            aria-label={t("stream.info")}
            onClick={onInfo}
          >
            <Icon name="info" size={24} />
          </button>
        )}
        <ShareButton
          locale={locale}
          url={postUrl(ctx, id, note)}
          title={title}
          embed={
            note
              ? undefined
              : {
                  publicId: id,
                  type,
                  origin: ctx.origin,
                  policy: ctx.embedPolicy,
                  restricted: ctx.restricted,
                  ratio,
                }
          }
        />
      </div>
    </div>
  );
}
