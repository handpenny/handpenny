import { readFileSync, rmSync } from "node:fs";
import { type DefaultTheme, defineConfig } from "vitepress";

/** The same two settings as the app. The docs live next to it, under `docs/`. */
const base = `${process.env.BASE_PATH ?? "/"}docs/`;
const app = `${process.env.SITE_URL ?? "http://localhost:4173"}/`;
const repo = "https://github.com/handpenny/handpenny-app";

/** The menu is `SUMMARY.md`, so that GitBook can show the same one. */
function menu(): DefaultTheme.SidebarItem[] {
  const summary = readFileSync(new URL("../SUMMARY.md", import.meta.url), "utf8");
  const first: DefaultTheme.SidebarItem[] = [];
  const groups: DefaultTheme.SidebarItem[] = [{ items: first }];
  let items = first;
  for (const line of summary.split(/\r?\n/)) {
    const [, heading] = /^## (.+)$/.exec(line) ?? [];
    if (heading) {
      items = [];
      groups.push({ text: heading, items });
    }
    const [, text, file] = /^\* \[(.+)\]\((.+)\.md\)$/.exec(line) ?? [];
    if (text && file) items.push({ text, link: file === "index" ? "/" : `/${file}` });
  }
  return groups;
}

export default defineConfig({
  title: "Handpenny docs",
  titleTemplate: ":title · Handpenny docs",
  description:
    "AI agents haggle for you on Stellar, inside limits that the contract enforces and nobody can read.",
  lang: "en",
  base,
  outDir: "../dist/docs",
  srcExclude: ["SUMMARY.md"],
  cleanUrls: true,
  // The pictures follow the system's colours, so the pages do too.
  appearance: "force-auto",
  head: [
    ["link", { rel: "icon", type: "image/svg+xml", href: `${base}favicon.svg` }],
    ["meta", { property: "og:image", content: `${app}social.png` }],
  ],
  vite: { publicDir: "../public" },
  // The app has the film already, and one copy on the site is enough.
  buildEnd: ({ outDir }) => rmSync(`${outDir}/demo.mp4`, { force: true }),
  themeConfig: {
    logo: "/mark.svg",
    siteTitle: "Handpenny docs",
    nav: [
      { text: "Open Handpenny", link: app, target: "_self", noIcon: true },
      { text: "GitHub", link: repo },
    ],
    sidebar: menu(),
    outline: { level: [2, 3], label: "On this page" },
    search: { provider: "local" },
    editLink: { pattern: `${repo}/edit/main/docs/:path`, text: "Suggest a change to this page" },
    docFooter: { prev: "Before", next: "Next" },
    externalLinkIcon: false,
    footer: {
      message:
        "Handpenny has not been audited. It runs on Stellar’s test network, with play money.",
    },
  },
});
