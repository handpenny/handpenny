/**
 * An owner's three limits, and the slips that prove a set of numbers is inside
 * them. The owner keeps an `OwnerSecret`. The agent only ever holds an
 * `Authority`, so it cannot give away a limit it was never told.
 */
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { fromBase64Url, toBase64Url } from "./base64.ts";
import { holds, MAX, SEAL_BYTES, type Side, seal, slip, steps, weaken } from "./seal.ts";

/** What two agents haggle over. */
export interface Numbers {
  /** Price of the whole order, in price steps. 1 to 10,000. */
  price: number;
  /** Percent of the price paid at the handshake. 0 to 100. */
  deposit: number;
  /** Days from the handshake to the delivery deadline. 0 to 365. */
  days: number;
}

export type Field = keyof Numbers;

/** One 32-byte value for each haggled number. */
export type Triple = Record<Field, Uint8Array>;
export type Seals = Triple;
export type Slips = Triple;

/** In the order the contract checks them. */
export const FIELDS: readonly Field[] = ["deposit", "days", "price"];

/** What an owner keeps to themselves. Anyone holding this can reach the limit. */
export interface OwnerSecret {
  side: Side;
  limits: Numbers;
  seeds: Triple;
}

/** The numbers asked for are past what this owner, or this agent, may agree to. */
export class PastLimit extends Error {
  override name = "PastLimit";
  readonly side: Side;
  readonly field: Field;
  constructor(side: Side, field: Field) {
    super(`${field} is past what the ${side === "buy" ? "buyer" : "seller"} allows`);
    this.side = side;
    this.field = field;
  }
}

/** True if `a` asks at least as much of the owner as `b` does. */
export function atLeastAsFar(side: Side, field: Field, a: number, b: number): boolean {
  return steps(side, a, MAX[field]) >= steps(side, b, MAX[field]);
}

function triple(make: (field: Field) => Uint8Array): Triple {
  return { price: make("price"), deposit: make("deposit"), days: make("days") };
}

/** Pick fresh seeds and seal an owner's limits. Publish `seals`, keep `secret`. */
export function sealLimits(side: Side, limits: Numbers): { secret: OwnerSecret; seals: Seals } {
  const seeds = triple(() => crypto.getRandomValues(new Uint8Array(SEAL_BYTES)));
  const secret: OwnerSecret = { side, limits: { ...limits }, seeds };
  return { secret, seals: sealsOf(secret) };
}

/** The public seals for a secret. The same secret always gives the same seals. */
export function sealsOf(secret: OwnerSecret): Seals {
  return triple((f) => seal(secret.side, secret.seeds[f], secret.limits[f], MAX[f]));
}

/** The first number that its slip does not prove, in the contract's order. */
export function firstUnproven(
  side: Side,
  seals: Seals,
  slips: Slips,
  numbers: Numbers,
): Field | undefined {
  return FIELDS.find((f) => !holds(side, seals[f], slips[f], numbers[f], MAX[f]));
}

/** What an owner sends an agent: how far it may go, and the slips that prove it. */
export interface AuthorityJson {
  side: Side;
  numbers: Numbers;
  slips: Record<Field, string>;
}

/**
 * How far an agent may go right now.
 *
 * Authority can be raised by the owner sending more slips. That needs no
 * transaction. It cannot be lowered, because the agent still has the old slips.
 */
export class Authority {
  readonly side: Side;
  readonly numbers: Readonly<Numbers>;
  readonly #slips: Slips;

  private constructor(side: Side, numbers: Numbers, slips: Slips) {
    this.side = side;
    this.numbers = { ...numbers };
    this.#slips = slips;
  }

  /** Owner side: allow the agent up to `numbers`. Throws if that is past a limit. */
  static grant(secret: OwnerSecret, numbers: Numbers): Authority {
    const slips = triple((f) => {
      const proof = slip(secret.side, secret.seeds[f], secret.limits[f], numbers[f], MAX[f]);
      if (!proof) throw new PastLimit(secret.side, f);
      return proof;
    });
    return new Authority(secret.side, numbers, slips);
  }

  /** Agent side: take what the owner sent, after checking it against the seals on-chain. */
  static receive(json: AuthorityJson, seals: Seals): Authority {
    const slips = triple((f) => hexToBytes(json.slips[f]));
    const wrong = firstUnproven(json.side, seals, slips, json.numbers);
    if (wrong) throw new Error(`the ${wrong} slip does not match the seal on-chain`);
    return new Authority(json.side, json.numbers, slips);
  }

  /** True if the agent may agree to these numbers. */
  covers(numbers: Numbers): boolean {
    return FIELDS.every((f) => atLeastAsFar(this.side, f, this.numbers[f], numbers[f]));
  }

  /** The slips for these numbers. Throws `PastLimit` if the agent may not agree to them. */
  slipsFor(numbers: Numbers): Slips {
    return triple((f) => {
      const proof = weaken(this.side, this.#slips[f], this.numbers[f], numbers[f], MAX[f]);
      if (!proof) throw new PastLimit(this.side, f);
      return proof;
    });
  }

  /** Combine with newer slips, keeping whichever goes further for each number. */
  raise(newer: Authority): Authority {
    if (newer.side !== this.side) throw new Error("those slips are for the other side");
    const further = (f: Field) =>
      atLeastAsFar(this.side, f, newer.numbers[f], this.numbers[f]) ? newer : this;
    const from = { price: further("price"), deposit: further("deposit"), days: further("days") };
    return new Authority(
      this.side,
      {
        price: from.price.numbers.price,
        deposit: from.deposit.numbers.deposit,
        days: from.days.numbers.days,
      },
      triple((f) => from[f].#slips[f]),
    );
  }

  /** For sending to the agent. Treat it as a secret: it lets the holder spend up to `numbers`. */
  toJSON(): AuthorityJson {
    return {
      side: this.side,
      numbers: { ...this.numbers },
      slips: {
        price: bytesToHex(this.#slips.price),
        deposit: bytesToHex(this.#slips.deposit),
        days: bytesToHex(this.#slips.days),
      },
    };
  }
}

/** First byte of an encoded authority. Offers use 1 and splits use 2. */
const VERSION = 3;
const CODE_BYTES = 7 + 3 * SEAL_BYTES;
const CODE_ORDER: readonly Field[] = ["price", "deposit", "days"];

/**
 * An authority as one short line of text, for pasting into a chat with an agent.
 * It needs no signature: anyone can carry it, but only the owner could make it.
 */
export function encodeAuthority(authority: Authority): string {
  const { side, numbers, slips } = authority.toJSON();
  const bytes = new Uint8Array(CODE_BYTES);
  const view = new DataView(bytes.buffer);
  bytes[0] = VERSION;
  bytes[1] = side === "buy" ? 0 : 1;
  view.setUint16(2, numbers.price);
  bytes[4] = numbers.deposit;
  view.setUint16(5, numbers.days);
  CODE_ORDER.forEach((f, i) => {
    bytes.set(hexToBytes(slips[f]), 7 + i * SEAL_BYTES);
  });
  return toBase64Url(bytes);
}

/** Read a pasted authority and check it against the seals on-chain. */
export function decodeAuthority(text: string, seals: Seals): Authority {
  let bytes: Uint8Array;
  try {
    bytes = fromBase64Url(text.trim());
  } catch {
    throw new Error("that is not an authority code");
  }
  if (bytes.length !== CODE_BYTES || bytes[0] !== VERSION || (bytes[1] ?? 2) > 1) {
    throw new Error("that is not an authority code");
  }
  const view = new DataView(bytes.buffer);
  const slip = (i: number) =>
    bytesToHex(bytes.subarray(7 + i * SEAL_BYTES, 7 + (i + 1) * SEAL_BYTES));
  return Authority.receive(
    {
      side: bytes[1] === 0 ? "buy" : "sell",
      numbers: { price: view.getUint16(2), deposit: view.getUint8(4), days: view.getUint16(5) },
      slips: { price: slip(0), deposit: slip(1), days: slip(2) },
    },
    seals,
  );
}

/** An owner's secret as JSON, for a file or browser storage. */
export interface OwnerSecretJson {
  side: Side;
  limits: Numbers;
  seeds: Record<Field, string>;
}

export function secretToJson(secret: OwnerSecret): OwnerSecretJson {
  const { price, deposit, days } = secret.seeds;
  return {
    side: secret.side,
    limits: { ...secret.limits },
    seeds: { price: bytesToHex(price), deposit: bytesToHex(deposit), days: bytesToHex(days) },
  };
}

export function secretFromJson(json: OwnerSecretJson): OwnerSecret {
  return {
    side: json.side,
    limits: { ...json.limits },
    seeds: triple((f) => hexToBytes(json.seeds[f])),
  };
}
