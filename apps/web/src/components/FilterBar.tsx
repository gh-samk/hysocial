import { createT, type Locale } from "@hysocial/i18n";
import { FILTER_HREF, filterChips, type HomeFilter, type TypeFlags } from "../lib/home.ts";
import FilterChips from "./FilterChips.tsx";

/** Filterleiste unter dem Profilkopf; jeder Filter ist eine eigene Adresse (Direktlink), der Wechsel lädt die Seite. */
export default function FilterBar({
  locale,
  types,
  value,
  onMedia = false,
}: {
  locale: Locale;
  types: TypeFlags;
  value: HomeFilter;
  onMedia?: boolean;
}) {
  const t = createT(locale);
  const chips = filterChips(types).map((c) => ({ ...c, label: t(c.label) }));
  return (
    <div className="filterbar cw">
      <FilterChips
        items={chips}
        value={value}
        onChange={(k) => {
          if (k !== value) location.assign(`${FILTER_HREF[k]}?lang=${locale}`);
        }}
        label={t("mosaic.filterLabel")}
        onMedia={onMedia}
      />
    </div>
  );
}
