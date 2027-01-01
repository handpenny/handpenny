/**
 * What a demo leaves behind: every transaction, and what it is supposed to show.
 * Anyone who would rather not take the demo's word for it can check them later.
 */
import type { ErrorName, OwnerSecretJson } from "@handpenny/sdk";
import { z } from "zod";

const hex = z.string().regex(/^[0-9a-f]{64}$/, "expected 64 hex digits");
const id = z.number().int().positive();

const secretSchema: z.ZodType<OwnerSecretJson> = z.object({
  side: z.enum(["buy", "sell"]),
  limits: z.object({
    price: z.number().int().min(1).max(10_000),
    deposit: z.number().int().min(0).max(100),
    days: z.number().int().min(0).max(365),
  }),
  seeds: z.object({ price: hex, deposit: hex, days: hex }),
});

const ownerSchema = z.object({
  mandate: id,
  /** A real owner keeps this to themselves. A demo can show it, so that the seals can be opened. */
  secret: secretSchema,
});

const claimSchema = z.object({
  /** The function of the contract that was called. */
  call: z.enum(["open", "strike", "deliver", "object", "accept", "settle"]),
  hash: hex,
  /** The contract said no, with the error of this name. */
  refused: z.custom<ErrorName>((name) => typeof name === "string").optional(),
});

const orderSchema = z.object({
  goods: z.string(),
  buyer: ownerSchema,
  seller: ownerSchema,
  bargain: id,
  ending: z.enum(["paid", "split"]),
  /** In the order they happened. */
  claims: z.array(claimSchema),
});

const receiptSchema = z.object({
  handpenny: z.literal(1),
  network: z.string(),
  contract: z.string(),
  /** When the demo ended, in ISO 8601. */
  at: z.string(),
  /** Who did the talking. */
  speaker: z.string(),
  orders: z.array(orderSchema).min(1),
});

export type Claim = z.infer<typeof claimSchema>;
export type OrderReceipt = z.infer<typeof orderSchema>;
export type DemoReceipt = z.infer<typeof receiptSchema>;

/** Read a receipt from a file. Says plainly what is wrong with it. */
export function readReceipt(file: unknown): DemoReceipt {
  const parsed = receiptSchema.safeParse(file);
  if (!parsed.success) throw new Error(`this is not a receipt\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}
