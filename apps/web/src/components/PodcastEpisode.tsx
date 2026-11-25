import { useState } from "react";
import type { Locale } from "@hysocial/i18n";
import AudioPlayer from "./AudioPlayer.tsx";

/** Podcast-Player der Beitragsseite; das Tempo gilt, bis die Seite neu geladen wird. */
export default function PodcastEpisode(props: {
  locale: Locale;
  title: string;
  src: string;
  durationMs: number | null;
}) {
  const [rate, setRate] = useState(1);
  return <AudioPlayer {...props} rate={rate} onRate={setRate} />;
}
