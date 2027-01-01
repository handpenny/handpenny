/**
 * Offers. An offer is one agent's signature on `strike(terms)`, plus the three
 * slips that prove the terms are inside its owner's sealed limits. The other
 * side can turn it into a bargain without asking again, until it expires.
 */
import {
  Address,
  authorizeInvocation,
  type Keypair,
  type SigningCallback,
  xdr,
} from "@stellar/stellar-sdk";
import { BadSignature, readAuth } from "./auth.ts";
import { fromBase64Url, toBase64Url } from "./base64.ts";
import { decode, type Mandate, sameTable, strikeInvocation, type Terms } from "./contract.ts";
import { type Authority, type Field, firstUnproven, type Slips } from "./limits.ts";
import { SEAL_BYTES, type Side } from "./seal.ts";

export interface Offer {
  /** The Handpenny contract this offer is for. */
  contract: string;
  /** Which side made it. */
  by: Side;
  terms: Terms;
  slips: Slips;
  /** The agent's signed authorization of `strike(terms)`. */
  auth: xdr.SorobanAuthorizationEntry;
}

/** What can be read from a valid offer's signature. */
export interface OfferFacts {
  agent: string;
  /** The offer stops working once the network passes this ledger. */
  expiresLedger: number;
  nonce: bigint;
}

/** The offer is broken, out of date, or not what it claims to be. */
export class BadOffer extends BadSignature {
  override name = "BadOffer";
}

/** Sign an offer. Throws `PastLimit` if the terms are past the agent's authority. */
export async function signOffer(input: {
  contract: string;
  passphrase: string;
  terms: Terms;
  authority: Authority;
  agent: string;
  sign: Keypair | SigningCallback;
  expiresLedger: number;
}): Promise<Offer> {
  const { contract, terms, authority } = input;
  return {
    contract,
    by: authority.side,
    terms: { ...terms },
    slips: authority.slipsFor(terms),
    auth: await authorizeInvocation({
      signer: input.sign,
      publicKey: input.agent,
      validUntilLedgerSeq: input.expiresLedger,
      invocation: strikeInvocation(contract, terms),
      networkPassphrase: input.passphrase,
    }),
  };
}

/**
 * Check that an offer is a real signature on exactly these terms, for this
 * contract and network. Says nothing yet about the mandates it names.
 */
export function readOffer(
  offer: Offer,
  where: { contract: string; passphrase: string },
): OfferFacts {
  if (offer.contract !== where.contract) throw new BadOffer("it is for a different contract");
  const { by, ...facts } = readAuth(
    offer.auth,
    strikeInvocation(offer.contract, offer.terms),
    where.passphrase,
  );
  return { agent: by, ...facts };
}

/** What the reader of an offer knows: both mandates from the chain, and the time. */
export interface OfferContext {
  contract: string;
  passphrase: string;
  buy: Mandate;
  sell: Mandate;
  /** Latest ledger number. */
  ledger: number;
  /** Unix seconds. */
  now: number;
}

/**
 * Check everything about an offer that can be checked without the network. If
 * this passes, `strike` can only fail on the buyer's money or on the taker's
 * own slips.
 */
export function checkOffer(offer: Offer, context: OfferContext): OfferFacts {
  const facts = readOffer(offer, context);
  const { buy, sell } = context;
  const maker = offer.by === "buy" ? buy : sell;

  if (offer.terms.buy !== buy.id || offer.terms.sell !== sell.id) {
    throw new BadOffer("it names other mandates");
  }
  if (buy.side !== "buy" || sell.side !== "sell") throw new BadOffer("both are on the same side");
  if (facts.agent !== maker.agent) throw new BadOffer("it is signed by someone else's agent");
  if (facts.expiresLedger <= context.ledger) throw new BadOffer("it has expired");
  for (const mandate of [buy, sell]) {
    if (mandate.state.kind !== "open") throw new BadOffer(`mandate ${mandate.id} is closed`);
    if (mandate.expiresAt <= context.now) throw new BadOffer(`mandate ${mandate.id} has expired`);
  }
  if (!sameTable(buy.table, sell.table)) throw new BadOffer("the two tables differ");
  const invited =
    (buy.onlyWith ?? sell.owner) === sell.owner && (sell.onlyWith ?? buy.owner) === buy.owner;
  if (!invited) throw new BadOffer("one owner only deals with someone else");

  const wrong = firstUnproven(offer.by, maker.seals, offer.slips, offer.terms);
  if (wrong) throw new BadOffer(`the ${wrong} slip does not match the seal`);
  return facts;
}

// ---- as text ----

/** First byte of an encoded offer. Changes if the layout ever does. */
const VERSION = 1;
const ORDER: readonly Field[] = ["price", "deposit", "days"];
const HEADER = 2 + ORDER.length * SEAL_BYTES;

/** An offer as one line of text that is safe in a link, a chat message or JSON. */
export function encodeOffer(offer: Offer): string {
  const auth = offer.auth.toXdr();
  const bytes = new Uint8Array(HEADER + auth.length);
  bytes[0] = VERSION;
  bytes[1] = offer.by === "buy" ? 0 : 1;
  ORDER.forEach((field, i) => {
    bytes.set(offer.slips[field], 2 + i * SEAL_BYTES);
  });
  bytes.set(auth, HEADER);
  return toBase64Url(bytes);
}

/** Read an encoded offer. Throws `BadOffer` on anything malformed. Does not check the signature. */
export function decodeOffer(text: string): Offer {
  try {
    const bytes = fromBase64Url(text.trim());
    if (bytes[0] !== VERSION) throw new Error("unknown version");
    if (bytes[1] !== 0 && bytes[1] !== 1) throw new Error("unknown side");
    const auth = xdr.SorobanAuthorizationEntry.fromXdr(bytes.subarray(HEADER));
    const call = auth.rootInvocation.function;
    if (call.type !== "sorobanAuthorizedFunctionTypeContractFn") throw new Error("not a call");
    const terms = call.value.args[0];
    if (!terms) throw new Error("no terms");
    const slip = (i: number) => bytes.slice(2 + i * SEAL_BYTES, 2 + (i + 1) * SEAL_BYTES);
    return {
      contract: Address.fromScAddress(call.value.contractAddress).toString(),
      by: bytes[1] === 0 ? "buy" : "sell",
      terms: decode.terms(terms),
      slips: { price: slip(0), deposit: slip(1), days: slip(2) },
      auth,
    };
  } catch {
    throw new BadOffer("it could not be read. Part of it may be missing");
  }
}
