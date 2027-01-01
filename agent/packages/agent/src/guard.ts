/**
 * Checks what a speaker wrote before anyone else sees it.
 *
 * A model cannot give away the owner's limit, because it was never told. What it
 * can do is say a number that is not in the signed offer, or pass on a link. The
 * signed offer is what counts, but words that contradict it confuse people, so
 * the line is replaced with the template's.
 */
import { type Line, type Situation, say } from "./speaker.ts";

const MAX_LENGTH = 600;

export interface Checked extends Line {
  /** Why the speaker's own words were not used, if they were not. */
  replaced?: string;
}

/** Digits with optional thousands separators and decimals. */
const NUMBER = /\d+(?:[,\u00a0\u202f' ]\d{3})*(?:\.\d+)?/g;
const LINK = /https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|xyz|app|dev|me|ru|cn)\b/i;

/** Every number in a text, written one standard way: "1,350.50" becomes "1350.5". */
export function numbersIn(text: string): string[] {
  return (text.match(NUMBER) ?? []).map((found) => {
    const plain = found.replace(/[^\d.]/g, "");
    const [whole = "", fraction = ""] = plain.split(".");
    const tail = fraction.replace(/0+$/, "");
    return whole.replace(/^0+(?=\d)/, "") + (tail ? `.${tail}` : "");
  });
}

/** Keep the speaker's line if it is fit to send, or swap in the template's. */
export function check(line: Line, situation: Situation): Checked {
  const { options, ours, theirs, brief } = situation;
  const valid = Number.isInteger(line.choice) && options[line.choice] !== undefined;
  const choice = valid || options.length === 0 ? line.choice : 0;
  const option = options[choice];

  const text = clean(line.text);
  const problem = () => {
    if (!valid && options.length > 0) return "it picked an option that was not on the menu";
    if (text === "") return "it said nothing";
    if (text.length > MAX_LENGTH) return `it ran past ${MAX_LENGTH} characters`;
    if (LINK.test(text)) return "it contained a link";
    const known = [option, ours, theirs].flatMap((o) =>
      o ? [o.price, o.deposit, o.delivery] : [],
    );
    const allowed = new Set(numbersIn([...known, brief ?? ""].join(" ; ")));
    const stray = numbersIn(text).find((n) => !allowed.has(n));
    return stray && `it mentioned ${stray}, which is not in any offer`;
  };
  const replaced = problem();
  return replaced ? { choice, text: say(situation, choice), replaced } : { choice, text };
}

/** Drop control and invisible characters, and squeeze runs of white space. */
export function clean(text: string): string {
  return text
    .replace(/[\p{Cc}\p{Cf}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}
