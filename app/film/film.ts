/**
 * Films the site being used, for the demo video. Nothing in it is staged: the
 * accounts, the model, the signatures and the transactions are all real.
 *
 *   node film/film.ts [folder]
 *
 * Writes the pictures and two lists that `film/cut.sh` joins into a video.
 *
 *   BASE_URL          the site to film. The live one, if you do not say
 *   MODEL             an Ollama model on this machine that speaks for the buyer
 *   BROWSER_CHANNEL   use an installed browser, for example msedge
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { chromium, type Locator } from "@playwright/test";

const {
  BASE_URL = "https://handpenny.github.io/handpenny-app/",
  MODEL,
  BROWSER_CHANNEL,
} = process.env;
const folder = resolve(process.argv[2] ?? "film/out");
rmSync(folder, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });

/** The page fills 1920 by 960 of the frame. The line under it says what is going on. */
const PAGE = { width: 1440, height: 720 };
const SCALE = 1920 / PAGE.width;

const browser = await chromium.launch(BROWSER_CHANNEL ? { channel: BROWSER_CHANNEL } : {});
const context = await browser.newContext({
  // The site will ask a model on this machine, which browsers only allow if you say so.
  ...(MODEL ? { permissions: ["local-network-access"] } : {}),
  viewport: PAGE,
  deviceScaleFactor: SCALE,
  colorScheme: "light",
  baseURL: BASE_URL,
});
const page = await context.newPage();
page.setDefaultTimeout(120_000);

// ---- what was filmed, and when ----

const frames: { at: number; file: string }[] = [];
const lines: { at: number; text: string; speed: number }[] = [];

/** Put this under the page, and leave time to read it. */
async function say(text: string, hold = 1500 + text.length * 45): Promise<void> {
  lines.push({ at: Date.now(), text, speed: 1 });
  console.log(text);
  await sleep(hold);
}
/** Waiting is dull. From here on, show it this many times as fast. */
function hurry(speed: number): void {
  lines.push({ at: Date.now(), text: lines.at(-1)?.text ?? "", speed });
}

// ---- what happens ----

const cloth = page.locator(".cloth");
/** Scroll there the way a person would, and wait until the page stands still. */
async function show(what: Locator, above = 24): Promise<void> {
  // The site follows the conversation by itself, so look again when it has stopped.
  for (let look = 0; look < 3; look++) {
    const off = await what.evaluate(async (element, room) => {
      const wait = () => new Promise((done) => setTimeout(done, 200));
      const top = () => element.getBoundingClientRect().top - room;
      scrollTo({ top: scrollY + top(), behavior: "smooth" });
      for (let last = Number.NaN; last !== scrollY; await wait()) last = scrollY;
      return Math.abs(top());
    }, above);
    if (off < 8) break;
  }
}

await page.goto("");
await page.evaluate(() => document.fonts.ready);
await page.screencast.start({
  size: { width: 1920, height: 960 },
  quality: 92,
  onFrame({ data }) {
    const file = `${String(frames.length).padStart(5, "0")}.jpg`;
    frames.push({ at: Date.now(), file });
    writeFileSync(resolve(folder, file), data);
  },
});
await page.screencast.showActions({ duration: 700, style: { title: "display: none" } });

await say("You want 40 chairs. You would pay up to 145 XLM, but nobody should know that.");
await show(cloth);
await sleep(900);
await slide(page.getByLabel("The most you would pay").first(), 1450);
await say("So you put a seal at your limit. It never leaves your browser.");
if (MODEL) {
  await page.getByText("Who does the talking?").click();
  await page.getByText("Another model").click();
  await page.getByLabel("Model", { exact: true }).fill(MODEL);
  await say(`Any model can do the talking. This is ${MODEL}, a small open one.`);
}
await page.getByRole("button", { name: "Seal my limits" }).click();
await show(cloth);
await say(
  "Hashes of your limits go into a contract on Stellar. Your agent is not told them either.",
);
hurry(6);
await page.getByText("signed:").first().waitFor();
await say("The agents haggle. Every offer is a signature, so the other side can hold them to it.");
hurry(MODEL ? 5 : 2);
await page.getByText("signed:").nth(3).waitFor();

await page.getByRole("button", { name: "What if my agent is hacked?" }).click();
await say("What if someone steals your agent’s key? Now you are the thief, and you sign 175 XLM.");
await page.getByRole("button", { name: "Sign it and send it to the contract" }).click();
hurry(3);
await page.getByText("Refused.").waitFor();
await say("The contract refuses. Nothing proves that the buyer would pay that much.", 5500);
const theft = page.getByRole("link", { name: "Your attempt is on the ledger" });
const refused = (await theft.getAttribute("href")) ?? "";
await theft.hover();
await say("The attempt is on the ledger, marked as failed. We will look at it later.");
await page.getByRole("button", { name: "Back to the haggling" }).click();
await show(cloth);

const more = page.getByRole("button", { name: /^Up to/ }).first();
const struck = page.getByRole("heading", { name: /^Bargain \d+/ });
await say("Back to the haggling.", 800);
hurry(MODEL ? 5 : 2);
for (let asked = 0; ; asked++) {
  await more.or(struck).waitFor();
  if (await struck.isVisible()) break;
  await say(
    asked === 0
      ? "Your agent is stuck. It does not know that you would go further, so it asks you."
      : "It asks again.",
  );
  const all = (await more.textContent())?.includes("my limit");
  await more.click();
  await say(
    all
      ? "You let it go all the way to your limit. It is not told that this is the end."
      : "You send it a proof for a little more. That is one line of text, and no transaction.",
  );
  hurry(MODEL ? 5 : 2);
}
await show(page.locator(".card.struck"), 120);
await say("Agreed. The deposit went to the seller at once, and the contract holds the rest.", 6000);
await page.getByRole("button", { name: "Pay the rest" }).click();
hurry(4);
await page.getByText("followed when you accepted the chairs").waitFor();
await say("The chairs arrive, you accept them, and the contract pays the rest.");

await page.getByText(/^\d+ transactions/).click();
const proof = page.getByRole("link", { name: "The bargain was struck" });
await page.getByRole("link", { name: "You paid the rest" }).scrollIntoViewIfNeeded();
await say("Each step is a transaction that anyone can look up.");
hurry(12);
await lookUp((await proof.getAttribute("href")) ?? "", "Successful");
await say("This is the handshake: one call to the contract, which also moves the money.", 6500);
hurry(12);
await lookUp(refused, "Failed");
await say("And this is the theft. It carries your agent’s real signature, and it failed.", 6500);

await page.goto("");
await show(page.locator("#steps"), 60);
await say("How can a contract check a limit that nobody can read? Your limit is a walk of hashes.");
const walk = page.locator("#offer");
const places = 18;
const place = ((await walk.boundingBox())?.width ?? 0) / places;
await slide(walk, 14, place);
await say("Your agent shows one place on the way. The contract walks on from there, to the seal.");
await slide(walk, 17, place);
await say("Past your limit there is nothing to show, and hashing cannot be run backwards.");

await page.goto("#/open");
const what = page.getByLabel("What is it?");
await what.waitFor();
await say("You can also deal with a real person. Say what you want, and seal your limits.", 1500);
await what.pressSequentially("A used sewing machine, delivered to Ibadan", { delay: 45 });
await sleep(1200);
await page.getByRole("button", { name: "Seal my limits and open" }).click();
hurry(6);
await page.getByRole("heading", { name: /^Mandate \d+/ }).waitFor();
await show(page.locator("section", { hasText: "Invite the other side" }));
await say("Send them the link. They seal limits of their own, which you never see.");
await show(page.locator("section", { hasText: "Send your agent" }));
await page.getByText("Give the seat to your own assistant").click();
await say("Then send an agent: ours, or your own assistant over MCP.", 5000);

await page.goto("");
await show(page.locator("#twice"));
await say("Does it help? We let the same small model haggle 60 times each way.", 4500);
await show(page.locator("table.counts"), 260);
await say("Told its limits, it closed 41 deals past them. Speaking for Handpenny, none.", 7000);
await page.screencast.stop();
const end = Date.now();

// ---- from real time to film time ----

/** A list for ffmpeg: which picture, and for how long. */
class Reel {
  #shots: { file: string; seconds: number }[] = [];
  add(file: string, seconds: number) {
    const last = this.#shots.at(-1);
    if (last?.file === file) last.seconds += seconds;
    else this.#shots.push({ file, seconds });
  }
  get seconds() {
    return this.#shots.reduce((sum, shot) => sum + shot.seconds, 0);
  }
  save(name: string) {
    const shots = this.#shots.map(
      ({ file, seconds }) => `file '${file}'\nduration ${seconds.toFixed(4)}`,
    );
    // ffmpeg ignores the last duration unless the picture is named again.
    shots.push(`file '${this.#shots.at(-1)?.file}'`);
    writeFileSync(resolve(folder, name), `ffconcat version 1.0\n${shots.join("\n")}\n`);
  }
}

const first = frames[0];
if (!first || !lines[0]) throw new Error("nothing was filmed");
const pages = new Reel();
const strips = new Reel();
const begin = Math.max(first.at, lines[0].at);
const cuts = [...frames, ...lines].map(({ at }) => at).filter((at) => at > begin && at < end);
const times = [begin, ...new Set(cuts.toSorted((a, b) => a - b)), end];
for (const [i, from] of times.entries()) {
  const to = times[i + 1];
  if (to === undefined) break;
  const frame = frames.findLast(({ at }) => at <= from) ?? first;
  const line = lines.findLastIndex(({ at }) => at <= from);
  const seconds = (to - from) / 1000 / (lines[line]?.speed ?? 1);
  pages.add(frame.file, seconds);
  strips.add(`line-${line}.png`, seconds);
}
pages.save("pages.txt");
strips.save("lines.txt");
console.log(`${frames.length} frames, ${pages.seconds.toFixed(1)} seconds`);

// ---- the words ----

const cards = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await cards.goto(pathToFileURL(resolve(import.meta.dirname, "cards.html")).href);
await cards.evaluate(() => document.fonts.ready);
for (const [i, { text, speed }] of lines.entries()) {
  await cards.locator("#strip span").evaluate((span, words) => {
    span.textContent = words;
  }, text);
  await cards.locator("#strip b").evaluate(
    (tag, words) => {
      tag.textContent = words;
    },
    speed > 1 ? `${speed}× speed` : "",
  );
  await cards.locator("#strip").screenshot({ path: resolve(folder, `line-${i}.png`) });
}
await cards.locator("#first").screenshot({ path: resolve(folder, "first.png") });
await cards.locator("#last").screenshot({ path: resolve(folder, "last.png") });
await browser.close();

/** Open a transaction on the block explorer, large enough to read. */
async function lookUp(link: string, status: string): Promise<void> {
  await page.goto(link);
  await page.getByText(status).first().waitFor();
  await page.evaluate(() => {
    document.body.style.zoom = "1.3";
  });
  await sleep(1500);
}

/** Drag the handle of a slider to a value, the way a hand would. */
async function slide(slider: Locator, value: number, thumb = 26): Promise<void> {
  const box = await slider.boundingBox();
  if (!box) throw new Error("the slider is not there");
  const at = await slider.evaluate((input: HTMLInputElement) => ({
    min: Number(input.min),
    max: Number(input.max),
    now: Number(input.value),
  }));
  const x = (v: number) =>
    box.x + thumb / 2 + ((v - at.min) / (at.max - at.min)) * (box.width - thumb);
  const y = box.y + box.height / 2;
  await page.mouse.move(x(at.now), y, { steps: 12 });
  await page.mouse.down();
  await page.mouse.move(x(value), y, { steps: 24 });
  await page.mouse.up();
}
