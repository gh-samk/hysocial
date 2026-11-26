import type { usePlayback } from "../lib/usePlayback.ts";
import type { ImageItem, NoteItem, PodcastItem, StreamItem, VideoItem } from "../lib/stream.ts";
import { ImageCard, NoteCard, PodcastCard } from "./FeedCards.tsx";
import FeedVideo from "./FeedVideo.tsx";
import type { PostCtx } from "./PostParts.tsx";

/** Was nur Video und Reel brauchen; Seiten ohne Autoplay (Einzelseite, Sammlung) lassen es weg. */
export type VideoExtras = {
  active: boolean;
  near: boolean;
  canAuto: boolean;
  /** Hinweis im Bild (nur Reel, kurz nach dem Start). */
  hint: string | null;
  onSound: () => void;
};

/** Eine Beitragskarte je Art, im Feed wie im Seitenfluss (Einzelseite, Sammlung) dieselbe. */
export default function PostCard({
  ctx,
  item,
  position,
  pb,
  extras,
  name,
  avatarUrl,
  linkImages = true,
}: {
  ctx: PostCtx;
  item: StreamItem;
  position: { current: number; total: number };
  pb: ReturnType<typeof usePlayback>;
  extras?: VideoExtras;
  name: string;
  avatarUrl: string | null;
  linkImages?: boolean;
}) {
  const info = () => pb.setSheet(item);
  const video = (v: VideoItem) => (
    <FeedVideo
      ctx={ctx}
      item={v}
      position={position}
      active={extras?.active ?? false}
      near={extras?.near ?? true}
      muted={pb.muted}
      rate={pb.rate}
      canAuto={extras?.canAuto ?? false}
      soundFlash={pb.flash?.id === v.id ? pb.flash.sound : null}
      hint={extras?.hint ?? null}
      onSound={extras?.onSound ?? (() => pb.toggleSound(v.id))}
      onSpeed={() => pb.setSheet("speed")}
      onInfo={info}
    />
  );
  const image = (i: ImageItem) => <ImageCard ctx={ctx} item={i} link={linkImages} onInfo={info} />;
  const podcast = (i: PodcastItem) => (
    <PodcastCard ctx={ctx} item={i} rate={pb.audioRate} onRate={pb.setAudioRate} onInfo={info} />
  );
  const note = (i: NoteItem) => <NoteCard ctx={ctx} item={i} name={name} avatarUrl={avatarUrl} />;
  return item.type === "note"
    ? note(item)
    : item.type === "image"
      ? image(item)
      : item.type === "podcast"
        ? podcast(item)
        : video(item);
}
