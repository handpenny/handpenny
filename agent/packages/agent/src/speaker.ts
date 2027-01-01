/**
 * The part that talks. A speaker picks one option from the strategist's menu and
 * says it in words. It can be a language model, because nothing it is told is
 * secret and nothing it picks can cost the owner more.
 */
import { formatAmount, type Numbers, type Side, type TokenInfo } from "@handpenny/sdk";

/** An offer the way a person would say it. */
export interface Spoken {
  price: string;
  deposit: string;
  delivery: string;
}

export interface Situation {
  /** Which side we speak for. */
  side: Side;
  /** The written description of the goods, if the owner shared it. */
  brief?: string | undefined;
  move: "open" | "counter" | "accept" | "walk";
  /**
   * For "open" and "counter", offers to choose from. They are all worth the same
   * to the owner. For "accept" it is the offer being taken. Empty for "walk".
   */
  options: Spoken[];
  /** Our own last offer. */
  ours?: Spoken | undefined;
  /** The other side's latest offer. */
  theirs?: Spoken | undefined;
  /** The conversation so far, oldest first. */
  said: { by: "us" | "them"; text: string }[];
}

export interface Line {
  /** Which option, counting from 0. */
  choice: number;
  text: string;
}

export interface Speaker {
  /** Shown to people watching, for example "Claude" or "Template". */
  name: string;
  speak(situation: Situation): Promise<Line>;
}

/** Put numbers into words. `step` and `token` come from the table. */
export function inWords(numbers: Numbers, step: bigint, token: TokenInfo): Spoken {
  const { price, deposit, days } = numbers;
  return {
    price: `${formatAmount(step * BigInt(price), token.decimals)} ${token.symbol}`,
    deposit: `${deposit}%`,
    delivery: days === 1 ? "1 day" : `${days} days`,
  };
}

const whole = (o: Spoken) =>
  `${o.price}, with ${o.deposit} up front and delivery within ${o.delivery}`;

/** The three things an offer is made of. */
const PARTS = ["price", "deposit", "delivery"] as const;
type Part = (typeof PARTS)[number];
type Phrase = Record<Part, (value: string) => string>;

/** Ways to say that a number moved. */
const MOVES: Record<Side, Phrase> = {
  buy: {
    price: (v) => `go up to ${v}`,
    deposit: (v) => `pay ${v} up front`,
    delivery: (v) => `wait ${v}`,
  },
  sell: {
    price: (v) => `come down to ${v}`,
    deposit: (v) => `take ${v} up front`,
    delivery: (v) => `deliver within ${v}`,
  },
};

const NAMES: Phrase = {
  price: (v) => v,
  deposit: (v) => `${v} up front`,
  delivery: (v) => v,
};

const STAYS: Phrase = {
  price: (v) => `The price stays at ${v}.`,
  deposit: (v) => `The deposit stays at ${v}.`,
  delivery: (v) => `Delivery stays at ${v}.`,
};

/** "a", "a and b", "a, b and c" */
function list(items: string[]): string {
  const last = items.at(-1) ?? "";
  return items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${last}` : last;
}

/**
 * Says the first option in plain sentences. Needs no model and no key, and is
 * what every other speaker falls back to.
 */
export const template: Speaker = {
  name: "Template",
  async speak(situation) {
    return { choice: 0, text: say(situation, 0) };
  },
};

/** The template's words for one option. */
export function say(situation: Situation, choice: number): string {
  const { side, move, options, ours, theirs } = situation;
  const option = options[choice];
  if (move === "walk" || !option) {
    return "I have gone as far as I am allowed to go. Thank you for your time.";
  }
  if (move === "accept") return `Agreed: ${whole(option)}. It is signed.`;
  if (move === "open" || !ours) {
    const offer = side === "buy" ? "I can pay" : "I can supply this for";
    return `Hello. ${offer} ${whole(option)}.`;
  }

  if (PARTS.every((part) => option[part] === ours[part])) {
    return `My offer stands: ${whole(option)}.`;
  }

  const met = PARTS.filter((part) => option[part] === theirs?.[part]);
  const rest = PARTS.filter((part) => !met.includes(part));
  const moved = rest.filter((part) => option[part] !== ours[part]);
  const words = (parts: readonly Part[], phrase: Phrase) => parts.map((p) => phrase[p](option[p]));
  const sentences: string[] = [];
  if (moved.length > 0) sentences.push(`I can ${list(words(moved, MOVES[side]))}.`);
  if (met.length > 0) {
    sentences.push(`${list(words(met, NAMES))} ${met.length > 1 ? "are" : "is"} fine with me.`);
  }
  const same = rest.filter((part) => !moved.includes(part));
  return [...sentences, ...words(same, STAYS)].join(" ");
}
