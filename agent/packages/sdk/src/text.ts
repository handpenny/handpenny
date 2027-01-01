/**
 * Hashing written text. The brief, the delivery evidence and the reason for an
 * objection all go on-chain as a hash, so the words themselves stay private.
 */
import { sha256 } from "@noble/hashes/sha2.js";

/**
 * SHA-256 of a text, ignoring differences people cannot see: line endings,
 * space at either end, and how accented letters are encoded.
 *
 * Both owners need the same brief hash to sit at the same table, and one of
 * them has usually pasted the text from a chat app.
 */
export function hashText(text: string): Uint8Array {
  const plain = text.normalize("NFC").replace(/\r\n?/g, "\n").trim();
  return sha256(new TextEncoder().encode(plain));
}
