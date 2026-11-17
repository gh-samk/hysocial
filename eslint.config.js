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
);
