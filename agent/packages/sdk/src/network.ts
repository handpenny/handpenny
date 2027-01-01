/** Where the contract lives. */
import { Networks } from "@stellar/stellar-sdk";

export interface Network {
  name: string;
  passphrase: string;
  rpcUrl: string;
  /** A server that remembers every transaction. RPC servers only keep about a week. */
  horizonUrl: string;
  /** Gives new accounts test money. Without it, `fund` asks the RPC server for one. */
  friendbotUrl?: string;
  /** The Handpenny contract on this network. */
  contract: string;
  /** Block explorer, without a trailing slash. */
  explorer: string;
}

/** From `deployments/testnet.json` in handpenny-contracts. Not audited. Test money only. */
export const TESTNET: Network = {
  name: "testnet",
  passphrase: Networks.TESTNET,
  rpcUrl: "https://soroban-testnet.stellar.org",
  horizonUrl: "https://horizon-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
  contract: "CDPEZJVZRKU2SGKL453BIHTTKALULHL6DYE4LV4DRZDR6QWJMOE7KL2X",
  explorer: "https://stellar.expert/explorer/testnet",
};

/** A page about a transaction, contract or account on the block explorer. */
export function explorerLink(
  network: Network,
  kind: "tx" | "contract" | "account",
  id: string,
): string {
  return `${network.explorer}/${kind}/${id}`;
}
