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
      "packages/db/drizzle/",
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
);
