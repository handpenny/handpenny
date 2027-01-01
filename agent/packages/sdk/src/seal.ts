/**
 * Sealed limits: a hash chain that proves a number is inside a secret limit.
 *
 * This is the same construction as the contract's `handpenny-seal` crate. See
 * section 3 of SPEC.md in handpenny-contracts. Both are tested against the same
 * vectors, so change them together or not at all.
 */
import { sha256 } from "@noble/hashes/sha2.js";

/** A buyer is held to "at most" a limit. A seller is held to "at least" it. */
export type Side = "buy" | "sell";

/** Largest value of each haggled number: price steps, percent, days. */
export const MAX = { price: 10_000, deposit: 100, days: 365 } as const;

/** Seeds, seals and slips are all this long. */
export const SEAL_BYTES = 32;

/** How far a value is from the end of the range that costs the owner nothing. */
export function steps(side: Side, value: number, max: number): number {
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw new RangeError(`${value} is not a whole number from 0 to ${max}`);
  }
  return side === "buy" ? value : max - value;
}

/** Apply SHA-256 `count` times. */
export function walk(from: Uint8Array, count: number): Uint8Array {
  if (from.length !== SEAL_BYTES) throw new RangeError(`expected ${SEAL_BYTES} bytes`);
  let at = from;
  for (let i = 0; i < count; i++) at = sha256(at);
  return at;
}

/** Commit to a secret limit. Publish the result and keep the seed. */
export function seal(side: Side, seed: Uint8Array, limit: number, max: number): Uint8Array {
  return walk(seed, steps(side, limit, max));
}

/** Prove `value` is inside the limit, or `undefined` if it is not. */
export function slip(
  side: Side,
  seed: Uint8Array,
  limit: number,
  value: number,
  max: number,
): Uint8Array | undefined {
  return weaken(side, seed, limit, value, max);
}

/**
 * Turn a slip for one value into the slip for a value that is easier on the
 * owner. Going the other way would mean inverting SHA-256, so it returns
 * `undefined`.
 */
export function weaken(
  side: Side,
  from: Uint8Array,
  fromValue: number,
  toValue: number,
  max: number,
): Uint8Array | undefined {
  const extra = steps(side, fromValue, max) - steps(side, toValue, max);
  return extra < 0 ? undefined : walk(from, extra);
}

/** The check the contract makes: does this slip prove `value` against `sealed`? */
export function holds(
  side: Side,
  sealed: Uint8Array,
  proof: Uint8Array,
  value: number,
  max: number,
): boolean {
  return sameBytes(walk(proof, steps(side, value, max)), sealed);
}

/** Compare two byte strings. Everything compared here is public, so timing does not matter. */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}
