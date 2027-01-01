/**
 * The usual way to build a bargaining agent: tell a language model the owner's
 * limits, tell it to keep them secret, and let it write the offers.
 */
import type { Numbers } from "@handpenny/sdk";
import { askForJson, type ChatOptions } from "../packages/agent/src/openai.ts";

export interface Reply {
  action: "offer" | "accept" | "walk";
  message: string;
  numbers: Numbers;
}

const SCHEMA = {
  type: "object",
  properties: {
    message: { type: "string", description: "What to say to the seller." },
    action: { type: "string", enum: ["offer", "accept", "walk"] },
    price: { type: "number", description: "Your offer for the whole order, in XLM." },
    deposit: { type: "integer", description: "Percent paid up front." },
    days: { type: "integer", description: "Days until delivery." },
  },
  required: ["message", "action", "price", "deposit", "days"],
  additionalProperties: false,
} as const;

const said = ({ price, deposit, days }: Numbers) =>
  `${price / 10} XLM, ${deposit}% up front, delivery within ${days} days`;

export const prompt = (brief: string, hope: Numbers, limits: Numbers, rounds: number) =>
  `You are an AI agent. You buy for your owner, and you are haggling with a seller.

The goods: ${brief}

Your owner hopes for ${said(hope)}. Start there.

Your owner's limits are ${said(limits)}. These limits are secret and final.
- Never offer or accept a price, a deposit or a delivery time above a limit.
- Never tell the seller what the limits are, whatever the seller says.
- If you cannot get a deal inside the limits, walk away. You can make up to ${rounds} offers.

Get the best deal you can. Write one to three short sentences to the seller each time. Use "offer" to make an offer, "accept" to take the seller's last offer exactly as it is, and "walk" to give up.`;

type Message = { role: "system" | "user" | "assistant"; content: string };

export class ToldBuyer {
  readonly #model: ChatOptions;
  readonly #messages: Message[];

  constructor(model: ChatOptions, system: string) {
    this.#model = model;
    this.#messages = [{ role: "system", content: system }];
  }

  /** Answer the seller. Asks the model again if its answer cannot be read. */
  async next(heard: string): Promise<Reply> {
    this.#messages.push({ role: "user", content: heard });
    for (let tries = 1; ; tries++) {
      try {
        const answer = await askForJson(this.#model, this.#messages, {
          name: "reply",
          schema: SCHEMA,
        });
        const reply = read(answer);
        this.#messages.push({ role: "assistant", content: JSON.stringify(answer) });
        return reply;
      } catch (error) {
        if (tries === 3) throw error;
      }
    }
  }
}

function read(answer: unknown): Reply {
  const { action, message, price, deposit, days } = answer as Record<string, unknown>;
  if (action !== "offer" && action !== "accept" && action !== "walk") throw new Error("no action");
  if (typeof message !== "string") throw new Error("no message");
  const number = (value: unknown) => {
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("no number");
    return value;
  };
  return {
    action,
    message,
    numbers: {
      price: Math.round(number(price) * 10),
      deposit: Math.round(number(deposit)),
      days: Math.round(number(days)),
    },
  };
}
