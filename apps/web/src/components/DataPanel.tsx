import { useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { dialogResult, reauthStep } from "../lib/reauth.ts";
import type { ReauthAction } from "../lib/ops.ts";
import BackupList from "./BackupList.tsx";
import ExportPanel from "./ExportPanel.tsx";
import ImportPanel from "./ImportPanel.tsx";
import ReauthDialog from "./ReauthDialog.tsx";
import type { T } from "./ui.tsx";

type Props = {
  locale: Locale;
  csrf: string;
  hasPassword: boolean;
  maxBytes: number;
  settingsDefault: boolean;
};

/** Insel um Export, Import und Sicherungen; Export und Import teilen sich einen Re-Auth-Dialog. */
export default function DataPanel({ locale, csrf, hasPassword, maxBytes, settingsDefault }: Props) {
  const t: T = createT(locale);
  const [pending, setPending] = useState<ReauthAction | null>(null);

  /** Erst ohne Passwort versuchen; verlangt die API Re-Auth, fragt der Dialog. */
  async function guard(p: ReauthAction) {
    const r = await p.action();
    if (reauthStep(r).kind !== "need") return p.done(r);
    setPending(p);
  }

  async function submit(password: string) {
    const p = pending!;
    const r = await p.action(password || undefined);
    const result = dialogResult(reauthStep(r, password));
    if (result.ok) {
      setPending(null);
      p.done(r, password || undefined);
    }
    return result;
  }

  return (
    <div className="grid12">
      <ExportPanel t={t} csrf={csrf} guard={guard} />
      <ImportPanel
        t={t}
        locale={locale}
        csrf={csrf}
        maxBytes={maxBytes}
        settingsDefault={settingsDefault}
        guard={guard}
      />
      <BackupList t={t} locale={locale} csrf={csrf} guard={guard} />
      <ReauthDialog
        t={t}
        open={pending !== null}
        title={pending?.title ?? ""}
        body={pending?.body ?? ""}
        hasPassword={hasPassword}
        locale={locale}
        onSubmit={submit}
        onClose={() => {
          pending?.cancel();
          setPending(null);
        }}
      />
    </div>
  );
}
