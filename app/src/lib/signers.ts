/** Who signs for an owner: a test key in this browser, or the Varial wallet. */
import { type AuthSigner, keypairSigner, TESTNET } from "@handpenny/sdk";
import { Keypair, type xdr } from "@stellar/stellar-sdk";
import { handpenny } from "./chain.ts";
import { keepKey, keyOf } from "./store.ts";
import { short } from "./words.ts";

/** A new test account with 10,000 test XLM. Its key is kept in this browser. */
export async function newTestAccount(): Promise<AuthSigner> {
  const key = Keypair.random();
  keepKey(key.publicKey(), key.secret());
  await handpenny.fund(key.publicKey());
  return keypairSigner(key);
}

const bytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

/** Varial used to be called Freighter. Loaded only when someone wants it. */
export async function connectWallet(): Promise<AuthSigner> {
  const wallet = await import("@stellar/varial-sdk");
  const { isConnected } = await wallet.isConnected();
  if (!isConnected) {
    throw new Error("there is no Varial wallet in this browser. Get it at varialwallet.com");
  }
  const { address, error } = await wallet.requestAccess();
  if (error || !address) throw new Error(error?.message ?? "the wallet did not share an address");
  const { networkPassphrase } = await wallet.getNetworkDetails();
  if (networkPassphrase !== TESTNET.passphrase) {
    throw new Error("your wallet is on another network. Switch it to Testnet and try again");
  }
  const options = { address, networkPassphrase };
  return {
    address,
    async signTransaction(envelope) {
      const signed = await wallet.signTransaction(envelope, options);
      if (signed.error) throw new Error(signed.error.message);
      return signed.signedTxXdr;
    },
    async signAuth(preimage: xdr.HashIdPreimage) {
      const signed = await wallet.signAuthEntry(preimage.toXdr("base64"), options);
      if (signed.error || !signed.signedAuthEntry) {
        throw new Error(signed.error?.message ?? "the wallet did not sign");
      }
      return { signature: bytes(signed.signedAuthEntry), publicKey: signed.signerAddress };
    },
  };
}

/** The signer for one address: the key kept here, or the wallet if it holds that address. */
export async function signerFor(address: string): Promise<AuthSigner> {
  const secret = keyOf(address);
  if (secret) return keypairSigner(Keypair.fromSecret(secret));
  const wallet = await connectWallet();
  if (wallet.address !== address) {
    throw new Error(
      `this needs the account ${short(address)}, and your wallet is on ${short(wallet.address)}`,
    );
  }
  return wallet;
}
