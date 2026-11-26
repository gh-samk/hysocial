// Passkey mit virtuellem Authenticator (CDP, nur Chromium). Das Gerät von Samuel ersetzt das nicht.
import { expect, test } from "playwright/test";
import { api, cfg, label, login, t, virtualAuthenticator } from "./helpers.ts";

test("Passkey hinzufügen, mit Passkey anmelden, entfernen, Rückfall auf Passwort", async ({
  page,
  context,
}) => {
  const { base, password } = cfg();
  const auth = await virtualAuthenticator(context, page);
  try {
    await login(page);
    // Reste früherer Läufe (die Instanz bleibt bestehen) entfernen, damit genau ein Passkey "E2E" existiert
    const pre = await api(page);
    const old = (await (await pre.get("/api/auth/credentials")).json()) as {
      items: { id: string; type: string }[];
    };
    for (const c of old.items.filter((i) => i.type === "passkey"))
      await pre.send("DELETE", `/api/auth/credentials/${c.id}`, {
        data: { currentPassword: password }, // Re-Auth steht hier im Body (Export und Import nehmen den Header)
      });
    await page.goto("/admin/settings?tab=security&lang=de");
    await page.getByRole("button", { name: t("account.passkeyAdd") }).click();
    await page.getByLabel(label("account.passkeyLabelField")).fill("E2E");
    await page.getByRole("button", { name: t("account.passkeyCreate") }).click();
    const dialog = page.locator("dialog[open]");
    // Die Re-Auth-Abfrage kommt erst nach der Server-Antwort (403): auf den Dialog warten, nicht nur zählen.
    if (
      await dialog.waitFor({ timeout: 5000 }).then(
        () => true,
        () => false,
      )
    ) {
      await dialog.getByLabel(label("reauth.password")).fill(password);
      await dialog.getByRole("button", { name: t("reauth.confirm") }).click();
    }
    await expect(page.getByText(t("account.passkeyAdded"))).toBeVisible();
    expect(await auth.credentials()).toHaveLength(1);

    const a = await api(page);
    await a.send("POST", "/api/auth/logout");
    await page.goto("/login?lang=de");
    await page.getByRole("button", { name: t("login.passkey") }).click();
    await expect(page).toHaveURL(/\/admin/);
    const b = await api(page); // neue Sitzung, neues CSRF-Token

    // Passkey entfernen (Re-Auth mit Passwort); danach bleibt nur das Passwort
    await page.goto("/admin/settings?tab=security&lang=de");
    await page.getByRole("button", { name: t("account.removeAria", { name: "E2E" }) }).click();
    const confirm = page.locator("dialog[open]");
    await confirm.getByLabel(label("reauth.password")).fill(password);
    await confirm.getByRole("button", { name: t("account.removeConfirm") }).click();
    await expect(page.getByText(t("account.removed"))).toBeVisible();
    // die letzte Anmeldemöglichkeit bleibt: Schaltfläche gesperrt, API antwortet 409
    const last = page.getByRole("button", {
      name: t("account.removeAria", { name: t("account.kindPassword") }),
    });
    await expect(last).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByText(t("account.removeLast"))).toBeVisible();
    const creds = (await (await b.get("/api/auth/credentials")).json()) as {
      items: { id: string }[];
    };
    expect(creds.items).toHaveLength(1);
    const del = await b.send("DELETE", `/api/auth/credentials/${creds.items[0]!.id}`, {
      data: { currentPassword: password }, // Re-Auth steht hier im Body (Export und Import nehmen den Header)
    });
    expect(del.status()).toBe(409);

    // Rückfall: Anmeldung mit Passwort im frischen Kontext
    await b.send("POST", "/api/auth/logout");
    await login(page);
    await expect(page).toHaveURL(new RegExp(`${base.replace(/[.:/]/g, "\\$&")}/admin`));
  } finally {
    await auth.remove();
  }
});
