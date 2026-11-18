import { useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { ratioVar, typeKey, type MediaType } from "../lib/media.ts";
import { Notice } from "./ui.tsx";

type Props = {
  locale: Locale;
  type: Exclude<MediaType, "image">;
  src: string;
  /** Poster (Video, Reel) bzw. Cover (Podcast). */
  poster: string | null;
  title: string;
  width: number | null;
  height: number | null;
};

/** Nur native Controls; nichts startet von selbst (kein autoplay, kein loop, preload="none"). */
export default function Player({ locale, type, src, poster, title, width, height }: Props) {
  const t = createT(locale);
  const [failed, setFailed] = useState(false);
  const label = t("player.label", { title, type: t(typeKey(type)) });
  const common = {
    controls: true,
    preload: "none" as const,
    src,
    "aria-label": label,
    onError: () => setFailed(true),
  };
  return (
    <div className={`player player-${type}`}>
      {type === "podcast" ? (
        <>
          {poster && (
            <img
              className="player-cover"
              src={poster}
              alt={t("player.coverAlt", { title })}
              decoding="async"
            />
          )}
          <audio {...common}>{t("player.unsupported")}</audio>
        </>
      ) : (
        <video
          {...common}
          playsInline
          poster={poster ?? undefined}
          width={width ?? undefined}
          height={height ?? undefined}
          style={{ aspectRatio: width && height ? `${width} / ${height}` : ratioVar(type) }}
        >
          {t("player.unsupported")}
        </video>
      )}
      {failed && (
        <Notice kind="danger">
          <p>{t("player.error")}</p>
          <p>{t("player.errorBody")}</p>
          <button type="button" className="link-btn" onClick={() => location.reload()}>
            {t("player.reload")}
          </button>
        </Notice>
      )}
    </div>
  );
}
