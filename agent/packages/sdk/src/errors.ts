/** The contract's error codes, and what each one means to a person. */

/**
 * Codes are never renumbered. See section 12 of SPEC.md in handpenny-contracts.
 *
 * 20 to 25 mean that a slip does not fit its seal. The number may still be one
 * that the owner would have agreed to. The contract cannot tell.
 */
const ERRORS = {
  1: ["NoSuchMandate", "There is no mandate with that number."],
  2: ["NoSuchBargain", "There is no bargain with that number."],
  3: ["BadStep", "The price step must be more than zero and not enormous."],
  4: ["BadInspection", "The inspection time must be between 1 minute and 30 days."],
  5: ["BadExpiry", "The mandate must end in the future and within 90 days."],
  6: ["SameParty", "The two sides must be different people with different agents."],
  7: ["WrongSide", "One mandate must be for buying and the other for selling."],
  8: ["MandateClosed", "One of the mandates was already used or revoked."],
  9: ["MandateExpired", "One of the mandates has expired."],
  10: ["DifferentTables", "The two owners did not agree on the same goods, token or rules."],
  11: ["NotInvited", "One owner only wants to deal with someone else."],
  12: ["OutOfRange", "The price, deposit or delivery days are out of range."],
  13: ["NotFunded", "The buyer does not have the money, or has not approved it."],
  20: ["BuyerPrice", "Nothing proves that the buyer would pay this price."],
  21: ["BuyerDeposit", "Nothing proves that the buyer would pay this much up front."],
  22: ["BuyerDays", "Nothing proves that the buyer would wait this long."],
  23: ["SellerPrice", "Nothing proves that the seller would take this price."],
  24: ["SellerDeposit", "Nothing proves that the seller would take this little up front."],
  25: ["SellerDays", "Nothing proves that the seller would deliver this soon."],
  30: ["BargainClosed", "This bargain is already closed."],
  31: ["NotDelivered", "Nothing has been delivered yet."],
  32: ["WindowOpen", "The buyer still has time to object."],
  33: ["WindowOver", "The time to object has passed."],
  34: ["NotDueYet", "The delivery deadline has not passed yet."],
  35: ["AlreadyDelivered", "The seller already marked this as delivered."],
  36: ["NotObjected", "The arbiter can only act after the buyer objects."],
  37: ["NoArbiter", "This bargain has no arbiter."],
  38: ["BadSplit", "The split must be between zero and the held balance."],
} as const satisfies Record<number, readonly [string, string]>;

export type ErrorCode = keyof typeof ERRORS;
export type ErrorName = (typeof ERRORS)[ErrorCode][0];

/** The contract said no. */
export class Refused extends Error {
  override name = "Refused";
  readonly code: ErrorCode;
  readonly reason: ErrorName;
  /** Set when the refused transaction still went on-chain. */
  readonly hash: string | undefined;
  constructor(code: ErrorCode, hash?: string) {
    const [reason, sentence] = ERRORS[code];
    super(sentence);
    this.code = code;
    this.reason = reason;
    this.hash = hash;
  }
}

/** The transaction failed for a reason that is not one of the contract's own errors. */
export class TxFailed extends Error {
  override name = "TxFailed";
  readonly hash: string | undefined;
  /** What the network reported, for a bug report. */
  readonly detail: string;
  constructor(message: string, detail: string, hash?: string) {
    super(message);
    this.detail = detail;
    this.hash = hash;
  }
}

/** A server stayed silent, or answered every time with an error. Another one may do better. */
export class NoAnswer extends TxFailed {
  override name = "NoAnswer";
  constructor(detail: string) {
    super("The Stellar network did not answer.", detail);
  }
}

export function isErrorCode(code: number): code is ErrorCode {
  return Object.hasOwn(ERRORS, code);
}

/** Every code with its name and sentence, for documentation and tests. */
export function errorTable(): { code: ErrorCode; name: ErrorName; sentence: string }[] {
  return Object.entries(ERRORS).map(([code, [name, sentence]]) => ({
    code: Number(code) as ErrorCode,
    name,
    sentence,
  }));
}
