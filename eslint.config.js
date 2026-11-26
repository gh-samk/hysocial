import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      ".claude/",
      ".playwright-mcp/",
      "**/node_modules/",
      "**/dist/",
      "**/.astro/",
      "data/",
      "demo/.data/",
      "demo/.run/",
      "packages/db/drizzle/",
      "docs/design/**", // Browser-Mockups (prototype, prototype-m5) ohne Build, kein Produktcode
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Dev-Paket: page.evaluate-Funktionen laufen im Browser.
    files: ["e2e/**/*.mjs"],
    languageOptions: {
      globals: {
        URL: "readonly",
        document: "readonly",
        getComputedStyle: "readonly",
        innerHeight: "readonly",
        innerWidth: "readonly",
      },
    },
  },
  {
    // Demo-Skripte laufen unter Node.
    files: ["demo/**/*.mjs"],
    languageOptions: {
      globals: {
        AbortSignal: "readonly",
        Buffer: "readonly",
        document: "readonly",
        URL: "readonly",
        fetch: "readonly",
        setTimeout: "readonly",
      },
    },
  },
);
