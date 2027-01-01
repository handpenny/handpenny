/** What the page shows while two agents haggle. No Stellar code in here, so the page loads fast. */
import type { Numbers, Side } from "@handpenny/sdk";

/** Prices are in tenths of an XLM. The rails on the page run from `hope` to `ask`. */
export const ORDER = {
  name: "40 stacking chairs",
  details: "Black, steel frame, new. Delivered to the community hall in Yaba, Lagos.",
  /** Where the buyer's agent starts. */
  hope: { price: 1000, deposit: 10, days: 7 },
  /** Where the seller's agent starts. */
  ask: { price: 1700, deposit: 60, days: 30 },
} as const;

export const FIRST_LIMITS: Numbers = { price: 1500, deposit: 40, days: 30 };

export type SpeakerChoice =
  | { kind: "template" }
  | { kind: "claude"; key: string }
  | { kind: "server"; url: string; model: string; key: string };

export interface Line {
  by: Side;
  text: string;
  /** The offer that was signed, or the one that was taken. */
  numbers?: Numbers;
  /** Why the guard did not use the model's own words. */
  replaced?: string;
}

/** The buyer's agent is stuck and waits for the visitor. */
export interface Question {
  theirs: Numbers;
  edge: Numbers;
  left: number;
  /** A step towards the limit, or nothing if the agent is nearly there already. */
  further?: Numbers;
}

export type Answer = "further" | "all" | "no";

/** What happened to the money, in words that are ready to show. */
export interface Deal {
  id: number;
  numbers: Numbers;
  total: string;
  deposit: string;
  held: string;
  /** "held" until the visitor decides what to do about the delivery. */
  state: "held" | "paying" | "paid" | "objecting" | "objected" | "splitting" | "split";
}

export interface Tx {
  what: string;
  hash: string;
}

export type Phase =
  | { at: "limits" }
  | { at: "accounts" }
  | { at: "mandates" }
  | { at: "talk" }
  | { at: "struck" }
  | { at: "walked"; by: Side }
  | { at: "failed"; message: string };

export interface TableState {
  phase: Phase;
  limits: Numbers;
  mandates?: { buy: number; sell: number };
  /** The buyer's three seals, as everyone else sees them. */
  seals?: Record<keyof Numbers, string>;
  /** How far the buyer's agent may go now. */
  edge?: Numbers;
  said: Line[];
  speaking?: Side;
  question?: Question;
  deal?: Deal;
  /** Set when something after the handshake did not work. */
  trouble?: string;
  txs: Tx[];
}

export type Verdict =
  | { allowed: true }
  | {
      allowed: false;
      message: string;
      code: number;
      name: string;
      /** The owner would have agreed to this, but never told the agent so. */
      within: boolean;
      /** The refused transaction, if it was sent. */
      hash?: string;
    };

/** What the page can do with a running table. */
export interface LiveTable {
  subscribe(changed: () => void): () => void;
  get(): TableState;
  answer(answer: Answer): void;
  /** Steal the agent's key, sign these numbers and try to strike them. */
  hack(numbers: Numbers): Promise<Verdict>;
  /** Hold the conversation while the visitor looks at something else. */
  pause(on: boolean): void;
  accept(): void;
  object(): void;
  splitInHalf(): void;
  stop(): void;
}

/** True if `numbers` cost the buyer no more than `edge` does, on all three. */
export const inside = (numbers: Numbers, edge: Numbers) =>
  numbers.price <= edge.price && numbers.deposit <= edge.deposit && numbers.days <= edge.days;
