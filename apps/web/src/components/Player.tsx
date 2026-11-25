import { useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { ratioVar } from "../lib/media.ts";
import { typeKey } from "../lib/media.ts";
import { Notice } from "./ui.tsx";

type Props = {
  locale: Locale;
  type: "video" | "reel";
  src: string;
  poster: string | null;
  title: string;
  width: number | null;
  height: number | null;
};

/** Video und Reel auf der Beitragsseite: nur native Controls; nichts startet von selbst (kein autoplay, kein loop, preload="none"). */
export default function Player({ locale, type, src, poster, title, width, height }: Props) {
  const t = createT(locale);
  const [failed, setFailed] = useState(false);
  return (
    <div className={`player player-${type}`}>
      <video
        controls
        preload="none"
        src={src}
        aria-label={t("player.label", { title, type: t(typeKey(type)) })}
        onError={() => setFailed(true)}
        playsInline
        poster={poster ?? undefined}
        width={width ?? undefined}
        height={height ?? undefined}
        style={{ aspectRatio: width && height ? `${width} / ${height}` : ratioVar(type) }}
      >
        {t("player.unsupported")}
      </video>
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
