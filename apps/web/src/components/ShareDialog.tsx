import { useRef, useState, type MouseEvent } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { typeSlug } from "../lib/feed.ts";
import type { MediaType } from "../lib/media.ts";
import { SECTION_KEY } from "../lib/public.ts";
import { embedCode, type EmbedPolicy } from "../lib/share.ts";
import CopyField from "./CopyField.tsx";
import { Icon } from "./ui.tsx";

type Props = {
  locale: Locale;
  postUrl: string;
  type: MediaType;
  publicId: string;
  title: string;
  visibility: "public" | "unlisted";
  embedPolicy: EmbedPolicy;
  origin: string;
};

/** Teilen: Link, Einbettungscode (je nach Richtlinie) und Feed (nur öffentliche Beiträge). Nur im Browser gerendert: ohne JS kein totes Bedienelement. */
export default function ShareDialog({
  locale,
  postUrl,
  type,
  publicId,
  title,
  visibility,
  embedPolicy,
  origin,
}: Props) {
  const t = createT(locale);
  const ref = useRef<HTMLDialogElement>(null);
  const [byKeyboard, setByKeyboard] = useState(false);
  const section = t(SECTION_KEY[type]);

  function open(e: MouseEvent) {
    setByKeyboard(e.detail === 0); // Klick ohne Zeiger = Tastatur: ohne Animation
    const d = ref.current;
    if (!d || d.open) return;
    d.showModal();
    d.querySelector<HTMLElement>(".copy-field button")?.focus();
  }

  return (
    <>
      <button type="button" className="btn btn-secondary" aria-haspopup="dialog" onClick={open}>
        <Icon name="share" size={16} />
        {t("share.open")}
      </button>
      <dialog
        ref={ref}
        className={`dialog share-dialog${byKeyboard ? " no-motion" : ""}`}
        aria-labelledby="share-dialog-title"
      >
        <div className="dialog-body">
          <div className="picker-head">
            <h2 id="share-dialog-title">{t("share.dialogTitle")}</h2>
            <button
              type="button"
              className="icon-btn"
              aria-label={t("share.close")}
              onClick={() => ref.current?.close()}
            >
              <Icon name="close" />
            </button>
          </div>
          <section>
            <h3>{t("share.linkTitle")}</h3>
            <CopyField
              locale={locale}
              label={t("share.linkLabel")}
              value={postUrl}
              copyLabel={t("share.copyLink")}
            />
          </section>
          {embedPolicy !== "off" && (
            <section>
              <h3>{t("share.embedSectionTitle")}</h3>
              <CopyField
                locale={locale}
                label={t("share.embedCodeLabel")}
                value={embedCode({
                  origin,
                  publicId,
                  type,
                  title: t("embed.frameTitle", { title }),
                })}
                copyLabel={t("share.copyEmbed")}
                multiline
              />
              <p className="help">{t("share.embedHint")}</p>
              {embedPolicy === "list" && <p className="help">{t("share.embedRestricted")}</p>}
            </section>
          )}
          {visibility === "public" && (
            <section>
              <h3>{t("share.feedTitle")}</h3>
              <CopyField
                locale={locale}
                label={t("share.feedLabel", { section })}
                value={`${origin}/feed/${typeSlug(type)}.xml`}
                copyLabel={t("share.copyFeed")}
              />
              <p className="help">{t("share.feedHint")}</p>
              {type === "podcast" && <p className="help">{t("share.feedPodcastHint")}</p>}
            </section>
          )}
        </div>
      </dialog>
    </>
  );
}
