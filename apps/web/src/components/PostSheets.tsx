import { createT, type Locale } from "@hysocial/i18n";
import { formatDate } from "../lib/format.ts";
import type { StreamItem } from "../lib/stream.ts";
import { Tags } from "./PostParts.tsx";
import { Sheet, SpeedSheet } from "./Sheet.tsx";

type Sheeted = "speed" | StreamItem | null;

function Info({
  locale,
  item,
  onClose,
}: {
  locale: Locale;
  item: Exclude<StreamItem, { type: "note" }>;
  onClose: () => void;
}) {
  const t = createT(locale);
  return (
    <Sheet locale={locale} title={t("stream.infoTitle")} onClose={onClose}>
      <h3 className="post-title">{item.title || t("media.untitled")}</h3>
      {item.description && <p className="post-desc">{item.description}</p>}
      <Tags locale={locale} tags={item.tags} />
      <p className="muted xs">
        <time dateTime={item.date}>
          {t("media.publishedOn", { date: formatDate(item.date, locale) })}
        </time>
      </p>
      {(item.type === "video" || item.type === "reel") && (
        <p className="muted xs">{t("stream.noCaptions")}</p>
      )}
    </Sheet>
  );
}

/** Tempo-Sheet oder Info-Sheet; der Untertitel-Hinweis steht nur bei Video und Reel (m5-spec 0.1 Punkt 10). */
export default function PostSheets({
  locale,
  sheet,
  rate,
  onRate,
  onClose,
}: {
  locale: Locale;
  sheet: Sheeted;
  rate: number;
  onRate: (r: number) => void;
  onClose: () => void;
}) {
  if (!sheet || (sheet !== "speed" && sheet.type === "note")) return null;
  return sheet === "speed" ? (
    <SpeedSheet locale={locale} value={rate} onChange={onRate} onClose={onClose} />
  ) : (
    <Info locale={locale} item={sheet} onClose={onClose} />
  );
}
