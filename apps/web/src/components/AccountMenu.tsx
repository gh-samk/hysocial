import { useEffect, useRef, useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import AvatarImg from "./AvatarImg.tsx";
import { Icon } from "./ui.tsx";

/** Konto-Menü der Inhaberin: Avatar-Knopf, darunter Verwaltung, Einstellungen, Abmelden. Besucher haben kein Menü (nur den Anmelde-Link). */
export default function AccountMenu({
  locale,
  name,
  avatarUrl,
  csrf,
  admin,
  bar,
}: {
  locale: Locale;
  name: string;
  avatarUrl: string | null;
  csrf: string;
  /** In der Verwaltung: "Verwaltung" ist aktiv und "Zur Seite" kommt dazu. */
  admin?: boolean;
  /** In der unteren Leiste (mobil): Knopf wie die Leistenpunkte, das Menü öffnet nach oben. */
  bar?: boolean;
}) {
  const t = createT(locale);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!host.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  async function logout() {
    if (busy) return;
    setBusy(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "x-csrf-token": csrf },
      });
    } catch {
      // offline: trotzdem zur Anmeldung, die Sitzung läuft serverseitig ab
    }
    location.assign(`/login?status=loggedOut&lang=${locale}`);
  }

  return (
    <div className="pophost" ref={host}>
      <button
        ref={trigger}
        type="button"
        className={bar ? "acct acct-bar" : "acct"}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="acct-menu"
        aria-label={`${name}, ${t("topbar.account")}`} // der sichtbare Name (ab 1024) steht im zugänglichen Namen (WCAG 2.5.3)
        onClick={() => setOpen(!open)}
      >
        <AvatarImg url={avatarUrl} name={name} />
        <span className="only-lg">{name}</span>
        <span className="only-lg">
          <Icon name="chevronDown" size={24} />
        </span>
        {bar && <span>{t("shell.tabAccount")}</span>}
      </button>
      {open && (
        <div
          className={bar ? "pop pop-up" : "pop"}
          id="acct-menu"
          role="group"
          aria-label={t("topbar.account")}
        >
          <div className="who">
            <AvatarImg url={avatarUrl} name={name} />
            <span>
              <b>{name}</b>
              <span className="muted">{t("accountMenu.role")}</span>
            </span>
          </div>
          <hr />
          <a
            className="mi"
            href={`/admin?lang=${locale}`}
            aria-current={admin ? "page" : undefined}
          >
            <Icon name="dashboard" size={24} />
            {t("adminBar.label")}
            <Icon name="chevronRight" size={24} />
          </a>
          <a className="mi" href={`/admin/settings?lang=${locale}`}>
            <Icon name="settings" size={24} />
            {t("accountMenu.settings")}
            <Icon name="chevronRight" size={24} />
          </a>
          {admin && (
            <a className="mi" href={`/?lang=${locale}`}>
              <Icon name="world" size={24} />
              {t("adminBar.toSite")}
            </a>
          )}
          <hr />
          <button
            type="button"
            className="mi danger"
            aria-busy={busy || undefined}
            onClick={logout}
          >
            <Icon name="logout" size={24} />
            {t("accountMenu.logout")}
          </button>
        </div>
      )}
    </div>
  );
}
