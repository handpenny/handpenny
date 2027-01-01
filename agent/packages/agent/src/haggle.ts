/** Two agents in one place, taking turns until one of them strikes or walks away. */
import type { Side } from "@handpenny/sdk";
import type { Negotiator, Step } from "./negotiator.ts";

export interface Said extends Step {
  by: Side;
}

/** Yields each turn as it happens. The last one has `struck` or `walked` set. */
export async function* haggle(first: Negotiator, second: Negotiator): AsyncGenerator<Said> {
  let speaking = first;
  let waiting = second;
  let step = await speaking.next();
  for (;;) {
    yield { by: speaking.side, ...step };
    if (speaking.over) {
      waiting.close();
      return;
    }
    [speaking, waiting] = [waiting, speaking];
    step = await speaking.next(step.turn);
  }
}
