import process from "node:process";
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import node from "@astrojs/node";

export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [react()],
  // Entwicklung: /api geht an die Hono-API; in Produktion übernimmt das Caddy.
  vite: {
    server: {
      proxy: {
        "/api": process.env.API_URL ?? "http://127.0.0.1:3001",
        "/mcp": process.env.API_URL ?? "http://127.0.0.1:3001",
      },
    },
  },
});
