import { useRef, useState } from "react";
import { createT, type Key, type Locale } from "@hysocial/i18n";
import type { Credential } from "../lib/account.ts";
import type { InstanceValues } from "../lib/settings.ts";
import AccountSettings from "./AccountSettings.tsx";
import AiAccess from "./AiAccess.tsx";
import InstanceSettings from "./InstanceSettings.tsx";
import { Icon } from "./ui.tsx";

export const TABS = [
  ["profile", "user", "settings.tabProfile"],
  ["look", "sun", "settings.tabLook"],
  ["content", "stack", "settings.tabContent"],
  ["security", "shieldCheck", "settings.tabSecurity"],
  ["ai", "robot", "settings.tabAi"],
] as const satisfies readonly (readonly [string, string, Key])[];
export type Tab = (typeof TABS)[number][0];
export const parseTab = (v: unknown): Tab => TABS.find(([id]) => id === v)?.[0] ?? "profile";

type Props = {
  locale: Locale;
  csrf: string;
  initialTab: Tab;
  profile: InstanceValues;
  avatarUrl: string | null;
  name: string;
  email: string;
  credentials: Credential[];
  hasPassword: boolean;
  origin: string;
  aiEnabled: boolean;
};

/** Reiter der Einstellungen (Muster "Tabs" der WAI-ARIA: Pfeiltasten, ein Tab-Stopp); alle Bereiche bleiben im DOM, damit ungespeicherte Eingaben nicht verloren gehen. */
export default function SettingsTabs(p: Props) {
  const t = createT(p.locale);
  const [tab, setTab] = useState<Tab>(p.initialTab);
  const list = useRef<HTMLDivElement>(null);

  const select = (next: Tab, focus = false) => {
    setTab(next);
    const u = new URL(location.href);
    u.searchParams.set("tab", next);
    history.replaceState(null, "", u);
    if (focus) list.current?.querySelector<HTMLElement>(`#tab-${next}`)?.focus();
  };
  const onKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex(([id]) => id === tab);
    const to =
      e.key === "ArrowRight"
        ? (i + 1) % TABS.length
        : e.key === "ArrowLeft"
          ? (i + TABS.length - 1) % TABS.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? TABS.length - 1
              : -1;
    if (to < 0) return;
    e.preventDefault();
    select(TABS[to]![0], true);
  };

  return (
    <div className="settings">
      <div
        ref={list}
        className="tabs"
        role="tablist"
        aria-label={t("adminNav.settings")}
        onKeyDown={onKey}
      >
        {TABS.map(([id, icon, key]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => select(id)}
          >
            <Icon name={icon} size={16} />
            {t(key)}
          </button>
        ))}
      </div>
      <InstanceSettings
        locale={p.locale}
        csrf={p.csrf}
        profile={p.profile}
        avatarUrl={p.avatarUrl}
        name={p.name}
        tab={tab === "profile" || tab === "look" || tab === "content" ? tab : "profile"}
        visible={tab === "profile" || tab === "look" || tab === "content"}
      />
      <div
        role="tabpanel"
        id="panel-security"
        aria-labelledby="tab-security"
        hidden={tab !== "security"}
      >
        <AccountSettings
          locale={p.locale}
          csrf={p.csrf}
          credentials={p.credentials}
          name={p.name}
          email={p.email}
        />
      </div>
      <div role="tabpanel" id="panel-ai" aria-labelledby="tab-ai" hidden={tab !== "ai"}>
        <AiAccess
          locale={p.locale}
          csrf={p.csrf}
          hasPassword={p.hasPassword}
          origin={p.origin}
          initialEnabled={p.aiEnabled}
        />
      </div>
    </div>
  );
}
