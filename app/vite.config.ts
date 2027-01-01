import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** Where the built site will be. GitHub Pages sets both in `.github/workflows/site.yml`. */
const base = process.env.BASE_PATH ?? "/";
const site = process.env.SITE_URL ?? "http://localhost:4173";

/**
 * Scripts come from this site and nowhere else. Requests may go anywhere,
 * because a visitor can point an agent at any model or any other agent.
 */
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src https: http://localhost:* http://127.0.0.1:*",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/** Adds what only makes sense in a finished build. The dev server needs inline scripts. */
const finish: Plugin = {
  name: "finish-html",
  apply: "build",
  transformIndexHtml: (html) => ({
    html: html.replaceAll("SITE_URL", site),
    tags: [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: POLICY },
        injectTo: "head-prepend",
      },
    ],
  }),
};

/** Work on the app and the agent together: HANDPENNY_AGENT=../handpenny-agent npm run dev */
const agent = process.env.HANDPENNY_AGENT;
const source = (path: string) => resolve(agent ?? "", "packages", path);

export default defineConfig({
  base,
  plugins: [react(), finish],
  resolve: {
    alias: agent
      ? [
          { find: /^@handpenny\/sdk$/, replacement: source("sdk/src/index.ts") },
          { find: /^@handpenny\/agent$/, replacement: source("agent/src/index.ts") },
          { find: /^@handpenny\/agent\/claude$/, replacement: source("agent/src/claude.ts") },
        ]
      : [],
  },
  build: { target: "es2023", chunkSizeWarningLimit: 1200 },
});
