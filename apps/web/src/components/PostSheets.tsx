import type { Locale } from "@hysocial/i18n";
import { SpeedSheet } from "./Sheet.tsx";

/** Tempo-Sheet; öffnet, solange `sheet` "speed" ist. */
export default function PostSheets({
  locale,
  sheet,
  rate,
  onRate,
  onClose,
}: {
  locale: Locale;
  sheet: "speed" | null;
  rate: number;
  onRate: (r: number) => void;
  onClose: () => void;
}) {
  if (!sheet) return null;
  return <SpeedSheet locale={locale} value={rate} onChange={onRate} onClose={onClose} />;
}
