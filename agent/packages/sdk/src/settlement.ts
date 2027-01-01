/**
 * Splitting the held balance by agreement. One owner signs `settle(id, amount)`
 * and sends it to the other as text. The other submits it with their own
 * signature. Like an offer, it is firm until it expires.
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
import { decode, settleInvocation } from "./contract.ts";

export interface Settlement {
  contract: string;
  bargain: number;
  /** How much of the held balance goes to the seller. The rest goes back to the buyer. */
  toSeller: bigint;
  auth: xdr.SorobanAuthorizationEntry;
}

export async function signSettlement(input: {
  contract: string;
  passphrase: string;
  bargain: number;
  toSeller: bigint;
  owner: string;
  sign: Keypair | SigningCallback;
  expiresLedger: number;
}): Promise<Settlement> {
  const { contract, bargain, toSeller } = input;
  return {
    contract,
    bargain,
    toSeller,
    auth: await authorizeInvocation({
      signer: input.sign,
      publicKey: input.owner,
      validUntilLedgerSeq: input.expiresLedger,
      invocation: settleInvocation(contract, bargain, toSeller),
      networkPassphrase: input.passphrase,
    }),
  };
}

/** Check the signature on a proposed split. Returns who proposed it. */
export function readSettlement(
  proposal: Settlement,
  where: { contract: string; passphrase: string },
): { by: string; expiresLedger: number } {
  if (proposal.contract !== where.contract) {
    throw new BadSignature("it is for a different contract");
  }
  const { contract, bargain, toSeller } = proposal;
  const { by, expiresLedger } = readAuth(
    proposal.auth,
    settleInvocation(contract, bargain, toSeller),
    where.passphrase,
  );
  return { by, expiresLedger };
}

/** First byte of an encoded split. Offers use 1. */
const VERSION = 2;

/** A proposed split as one line of text that is safe in a link. */
export function encodeSettlement(proposal: Settlement): string {
  const auth = proposal.auth.toXdr();
  const bytes = new Uint8Array(1 + auth.length);
  bytes[0] = VERSION;
  bytes.set(auth, 1);
  return toBase64Url(bytes);
}

/** Read an encoded split. Does not check the signature. */
export function decodeSettlement(text: string): Settlement {
  try {
    const bytes = fromBase64Url(text.trim());
    if (bytes[0] !== VERSION) throw new Error("unknown version");
    const auth = xdr.SorobanAuthorizationEntry.fromXdr(bytes.subarray(1));
    const call = auth.rootInvocation.function;
    if (call.type !== "sorobanAuthorizedFunctionTypeContractFn") throw new Error("not a call");
    const [id, amount] = call.value.args;
    if (id?.type !== "scvU32" || !amount) throw new Error("wrong arguments");
    return {
      contract: Address.fromScAddress(call.value.contractAddress).toString(),
      bargain: id.value,
      toSeller: decode.amount(amount),
      auth,
    };
  } catch {
    throw new BadSignature("it could not be read. Part of it may be missing");
  }
}
