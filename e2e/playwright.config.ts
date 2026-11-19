import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { defineConfig, devices } from "playwright/test";

const listing = process.argv.includes("--list");
const base = process.env.BASE_URL;
if (!base && !listing) {
  throw new Error(
    "BASE_URL fehlt. Beispiel: BASE_URL=http://localhost:4321 ADMIN_EMAIL=… ADMIN_PASSWORD=… pnpm e2e (nur Testinstanz, nie im Repo ablegen).",
  );
}
const host = new URL(base ?? "http://localhost").hostname;
if (!["localhost", "127.0.0.1", "[::1]"].includes(host) && process.env.ALLOW_REMOTE !== "1") {
  throw new Error(
    `BASE_URL zeigt auf ${host}. Nur localhost-Testinstanzen (ALLOW_REMOTE=1 für eigene Testsysteme).`,
  );
}

// Standard: installiertes Google Chrome (kein Download). E2E_CHANNEL=chromium nutzt das gebündelte Playwright-Chromium (pnpm e2e:install), msedge ist möglich.
const channel = process.env.E2E_CHANNEL || "chrome";

export default defineConfig({
  globalSetup: "./global-setup.mjs",
  testDir: "./specs",
  testMatch: "*.spec.ts",
  fullyParallel: false,
  workers: 1, // die Szenarien bauen aufeinander auf (eine Instanz, ein Besitzer)
  timeout: 90_000,
  reporter: [["list"]],
  outputDir: join(tmpdir(), "hysocial-e2e"),
  expect: { timeout: 10_000 },
  use: { baseURL: base, actionTimeout: 15_000, locale: "de-DE", trace: "retain-on-failure" },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], ...(channel === "chromium" ? {} : { channel }) },
    },
  ],
});
