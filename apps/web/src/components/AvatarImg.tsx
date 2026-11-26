/** Rundes Profilbild für React-Inseln (Gegenstück zu Avatar.astro); ohne Bild die Initialen. Quelle ist immer SiteInfo.avatarUrl. */
export default function AvatarImg({ url, name }: { url: string | null; name: string }) {
  return url ? (
    <img className="avatar avatar-sm" src={url} alt="" width="32" height="32" />
  ) : (
    <span
      className="avatar avatar-sm avatar-initial"
      aria-hidden="true"
      data-i={[...name][0]?.toUpperCase()}
    />
  );
}
