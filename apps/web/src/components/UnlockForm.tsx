import { useState } from "react";
import { createT, type Locale } from "@hysocial/i18n";
import { post } from "../lib/client.ts";
import { classify, messageFor, waitMinutes } from "../lib/outcome.ts";
import { Button, Field, Notice } from "./ui.tsx";

type Props = { locale: Locale; publicId: string };

/** Passwortfeld der neutralen Beitragsseite; nach Erfolg lädt die Seite neu (Cookie ist dann gesetzt). */
export default function UnlockForm({ locale, publicId }: Props) {
  const t = createT(locale);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);

  async function submit(e: React.SubmitEvent) {
    e.preventDefault();
    if (busy || blocked || password === "") return;
    setBusy(true);
    setWrong(false);
    setError(null);
    const r = await post(`/api/media/${encodeURIComponent(publicId)}/unlock`, { password });
    if (r.status === 204) return location.reload();
    setBusy(false);
    // 401 (falsch) und 404 (unbekannt) lauten gleich: die Seite verrät nicht, ob der Beitrag existiert.
    if (r.status === 401 || r.status === 404) {
      setWrong(true);
      setPassword("");
      document.getElementById("gate-password")?.focus();
      return;
    }
    setError(messageFor(t, r));
    if (classify(r) === "limited") {
      setBlocked(true);
      setTimeout(() => setBlocked(false), waitMinutes(r) * 60_000);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      {error && <Notice kind="danger">{error}</Notice>}
      <Field
        t={t}
        id="gate-password"
        label={t("visibility.gatePassword")}
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={setPassword}
        readOnly={busy}
        error={wrong ? "visibility.gateWrong" : undefined}
      />
      <Button
        block
        type="submit"
        aria-disabled={blocked || undefined}
        busy={busy}
        busyLabel={t("visibility.gateSubmitting")}
      >
        {t("visibility.gateSubmit")}
      </Button>
    </form>
  );
}
