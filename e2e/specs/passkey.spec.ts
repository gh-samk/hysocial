// Passkey mit virtuellem Authenticator (CDP, nur Chromium). Das Gerät von Samuel ersetzt das nicht.
import { expect, test } from "playwright/test";
import { cfg, login, t, virtualAuthenticator } from "./helpers.ts";

test("Passkey hinzufügen und mit Passkey anmelden", async ({ page, context }) => {
  const auth = await virtualAuthenticator(context, page);
  try {
    await login(page);
    await page.goto("/admin/settings?lang=de");
    await page.getByRole("button", { name: t("account.passkeyAdd") }).click();
    await page.getByLabel(t("account.passkeyLabelField")).fill("E2E");
    await page.getByRole("button", { name: t("account.passkeyCreate") }).click();
    const dialog = page.locator("dialog[open]");
    if (await dialog.count()) {
      await dialog.getByLabel(t("reauth.password")).fill(cfg().password);
      await dialog.getByRole("button", { name: t("reauth.confirm") }).click();
    }
    await expect(page.getByText(t("account.passkeyAdded"))).toBeVisible();
    expect(await auth.credentials()).toHaveLength(1);

    await page.request.post(`${cfg().base}/api/auth/logout`, {
      headers: {
        origin: cfg().base,
        "x-csrf-token": (
          (await (await page.request.get(`${cfg().base}/api/auth/me`)).json()) as { csrf: string }
        ).csrf,
      },
    });
    await page.goto("/login?lang=de");
    await page.getByRole("button", { name: t("login.passkey") }).click();
    await expect(page).toHaveURL(/\/admin/);
  } finally {
    await auth.remove();
  }
});
