import { useMemo } from "react";
import type { Locale } from "@hysocial/i18n";
import type { EmbedPolicy } from "../lib/share.ts";
import type { StreamItem } from "../lib/stream.ts";
import { usePlayback } from "../lib/usePlayback.ts";
import PostCard from "./PostCard.tsx";
import type { PostCtx } from "./PostParts.tsx";
import PostSheets from "./PostSheets.tsx";

/**
 * Beiträge im Seitenfluss (Einzelseite /p/<id>, Sammlung): dieselben Karten wie im Feed, ohne eigenen Scrollbereich.
 * Nichts startet von selbst; ein neu gestartetes Video pausiert die anderen. Das Bild führt nur in Listen zur Einzelseite.
 */
export default function PostFlow({
  locale,
  owner,
  origin,
  embedPolicy,
  restricted,
  items,
  siteName,
  avatarUrl,
  linkImages = false,
}: {
  locale: Locale;
  owner: boolean;
  origin: string;
  embedPolicy: EmbedPolicy;
  restricted?: boolean;
  items: StreamItem[];
  siteName: string;
  avatarUrl: string | null;
  linkImages?: boolean;
}) {
  const pb = usePlayback(locale, false);
  const ctx: PostCtx = useMemo(
    () => ({ locale, owner, origin, embedPolicy, restricted }),
    [locale, owner, origin, embedPolicy, restricted],
  );
  return (
    <div
      onPlayCapture={(e) => {
        if (!(e.target instanceof HTMLVideoElement)) return;
        e.currentTarget.querySelectorAll("video").forEach((v) => v !== e.target && v.pause());
      }}
    >
      {items.map((item, i) => (
        <PostCard
          key={item.id}
          ctx={ctx}
          item={item}
          position={{ current: i + 1, total: items.length }}
          pb={pb}
          name={siteName}
          avatarUrl={avatarUrl}
          linkImages={linkImages}
        />
      ))}
      <p className="visually-hidden" role="status">
        {pb.say}
      </p>
      <PostSheets
        locale={locale}
        sheet={pb.sheet}
        rate={pb.rate}
        onRate={pb.setRate}
        onClose={() => pb.setSheet(null)}
      />
    </div>
  );
}
