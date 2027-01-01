/**
 * Reading back a call that is already on the ledger, so that anyone can check
 * later what was signed, what was proven and whether the contract agreed.
 */
import { bytesToHex } from "@noble/hashes/utils.js";
import {
  Address,
  FeeBumpTransaction,
  scValToNative,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { readAuth } from "./auth.ts";
import { decode, strikeInvocation, type Terms } from "./contract.ts";
import type { Refused, TxFailed } from "./errors.ts";
import type { Slips } from "./limits.ts";
import type { Side } from "./seal.ts";

/** One call to a contract, as the ledger has it. */
export interface PastCall {
  hash: string;
  ledger: number;
  /** Unix seconds when that ledger closed. */
  at: number;
  /** False if the call failed. Then it changed nothing, and it is on the ledger all the same. */
  worked: boolean;
  /** Why it failed. Servers only remember this for about a week. */
  error?: Refused | TxFailed | undefined;
  /** Who sent it and paid the fee. */
  from: string;
  contract: string;
  method: string;
  /** What it was called with, as plain numbers, bigints, strings and bytes. */
  args: unknown[];
  /** What was struck, or what somebody tried to strike. */
  strike?: PastStrike;
}

export interface PastStrike {
  terms: Terms;
  slips: Record<Side, Slips>;
  /** Everyone whose signature on exactly these terms is good. */
  signedBy: string[];
}

/** What a server knows about a transaction. */
export interface Found {
  /** The signed transaction, as base64 XDR or already read. */
  envelope: string | xdr.TransactionEnvelope;
  ledger: number;
  at: number;
  worked: boolean;
  error?: PastCall["error"];
}

/** Take a transaction apart. Throws if it is not a call to a contract. */
export function readPast(
  { envelope, ...found }: Found,
  where: { contract: string; passphrase: string },
): PastCall {
  const sent = TransactionBuilder.fromXDR(envelope, where.passphrase);
  const tx = sent instanceof FeeBumpTransaction ? sent.innerTransaction : sent;
  const [operation] = tx.operations;
  const call =
    operation?.type === "invokeHostFunction" &&
    operation.func.type === "hostFunctionTypeInvokeContract" &&
    operation.func.value;
  if (!call) throw new Error("that transaction does not call a contract");

  const contract = Address.fromScAddress(call.contractAddress).toString();
  const past: PastCall = {
    // Worked out from what was signed, so a server cannot pass off another transaction.
    hash: bytesToHex(sent.hash()),
    ...found,
    from: tx.source,
    contract,
    method: call.functionName.toString(),
    args: call.args.map((value) => scValToNative(value) as unknown),
  };
  if (contract !== where.contract || past.method !== "strike") return past;

  const { terms, buySlips, sellSlips } = decode.strike(call.args);
  const signed = strikeInvocation(contract, terms);
  const signedBy = (operation.auth ?? []).flatMap((entry) => {
    // Whoever sends a transaction signs all of it, and the ledger has checked that.
    if (entry.credentials.type === "sorobanCredentialsSourceAccount") return tx.source;
    try {
      return readAuth(entry, signed, where.passphrase).by;
    } catch {
      return [];
    }
  });
  return { ...past, strike: { terms, slips: { buy: buySlips, sell: sellSlips }, signedBy } };
}
