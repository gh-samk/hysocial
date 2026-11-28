import { useState } from "react";
import type { Key, Locale } from "@hysocial/i18n";
import { rules } from "../lib/useForm.ts";
import { Sheet } from "./Sheet.tsx";
import { Button, Field, Notice, type T } from "./ui.tsx";

/** Sheet (mobil) bzw. Dialog (Desktop) zum Ändern von Name oder E-Mail-Adresse. */
export default function ProfileSheet({
  t,
  locale,
  kind,
  current,
  onSave,
  onClose,
}: {
  t: T;
  locale: Locale;
  kind: "name" | "email";
  current: string;
  /** Fehlertext bei Misserfolg, null bei Erfolg, undefined wenn nichts geschah (Passwortdialog abgebrochen). */
  onSave: (value: string) => Promise<string | null | undefined>;
  onClose: () => void;
}) {
  const [value, setValue] = useState(current);
  const [error, setError] = useState<Key | undefined>();
  const [failed, setFailed] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const rule = kind === "email" ? rules.email : rules.required;

  async function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    if (saving) return;
    const v = value.trim();
    const problem = rule(v, {});
    setError(problem ?? undefined);
    if (problem) return void document.getElementById(`profile-${kind}`)?.focus();
    setSaving(true);
    setFailed(null);
    const result = await onSave(v);
    setSaving(false);
    if (typeof result === "string") setFailed(result);
  }

  return (
    <Sheet
      locale={locale}
      title={t(kind === "name" ? "account.whoNameTitle" : "account.whoEmailTitle")}
      onClose={onClose}
    >
      <form className="stack4" onSubmit={submit} noValidate>
        <Field
          t={t}
          id={`profile-${kind}`}
          label={t(kind === "name" ? "setup.name" : "setup.email")}
          type={kind === "email" ? "email" : "text"}
          autoComplete={kind === "email" ? "email" : "name"}
          help={kind === "email" ? t("account.whoEmailReauth") : undefined}
          value={value}
          readOnly={saving}
          error={error}
          onChange={(v) => {
            setValue(v);
            setError(undefined);
          }}
        />
        {failed && <Notice kind="danger">{failed}</Notice>}
        <Button type="submit" busy={saving} busyLabel={t("account.whoSaving")}>
          {t("account.whoSave")}
        </Button>
      </form>
    </Sheet>
  );
}
