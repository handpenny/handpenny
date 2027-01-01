// Turns the brand pages into PNG files. Needs Microsoft Edge or Chrome.
//
//   node brand/render.mjs [msedge|chrome]
import { mkdirSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({ channel: process.argv[2] ?? "msedge" });
const page = await browser.newPage({ viewport: { width: 1280, height: 640 } });
const folder = pathToFileURL(`${import.meta.dirname}/`);
mkdirSync(new URL("out/", folder), { recursive: true });

async function shoot(file, query, size) {
  await page.setViewportSize(size);
  await page.goto(new URL(`banner.html${query}`, folder).href, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, clip: { x: 0, y: 0, ...size } });
  console.log(file);
}

const banner = { width: 1280, height: 360 };
await shoot(".github/assets/banner.png", "?repo=app", banner);
// For the other two repositories, to copy into their own `.github/assets`.
for (const repo of ["contracts", "agent"]) {
  await shoot(`brand/out/banner-${repo}.png`, `?repo=${repo}`, banner);
}
// What chat apps show when someone shares a link to the site.
await shoot("public/social.png", "?height=640", { width: 1280, height: 640 });

// A square for a GitHub organisation, which does not take SVG.
const mark = readFileSync(new URL("../public/mark.svg", folder), "utf8");
await page.setViewportSize({ width: 512, height: 512 });
await page.setContent(`<body style="margin: 0; background: #f7f8fc; padding: 56px">${mark}</body>`);
await page.locator("svg").evaluate((svg) => {
  svg.setAttribute("width", "400");
  svg.setAttribute("height", "400");
});
await page.screenshot({ path: "brand/out/avatar.png" });
console.log("brand/out/avatar.png");
await browser.close();
