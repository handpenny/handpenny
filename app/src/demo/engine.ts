/**
 * Runs one table: four test accounts, two sealed mandates and two agents. Keeps
 * a plain state object that the page draws. Loaded only when someone starts.
 */
import {
  CHAIRS,
  chat,
  haggle,
  type Negotiator,
  type Request,
  type Speaker,
  setTable,
  template,
} from "@handpenny/agent";
import {
  Authority,
  type Bargain,
  formatAmount,
  Handpenny,
  hashText,
  type Numbers,
  TESTNET,
  type TokenInfo,
} from "@handpenny/sdk";
import { partWay, sayError } from "../lib/words.ts";
import { hack } from "./hack.ts";
import {
  type Answer,
  type Deal,
  type LiveTable,
  ORDER,
  type SpeakerChoice,
  type TableState,
} from "./state.ts";

/** Time to read a message before the next one comes. */
const PACE_MS = 1100;
/** How much of the way to the limit the agent gets when the visitor says "a bit further". */
const FURTHER = 0.8;

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

async function speakerFor(choice: SpeakerChoice): Promise<Speaker> {
  if (choice.kind === "template") return template;
  if (choice.kind === "server") {
    return chat({ baseUrl: choice.url, model: choice.model, apiKey: choice.key || undefined });
  }
  const { claude } = await import("@handpenny/agent/claude");
  return claude({ apiKey: choice.key, dangerouslyAllowBrowser: true });
}

/** Someone who would sell, with limits that nobody is told. Different every time. */
function someSeller(): Numbers {
  const between = (low: number, high: number) =>
    low + ((crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) % (high - low + 1));
  return { price: between(1100, 1300), deposit: between(15, 25), days: between(5, 10) };
}

export function startTable(limits: Numbers, choice: SpeakerChoice): LiveTable {
  const handpenny = new Handpenny(TESTNET);
  const listeners = new Set<() => void>();
  let state: TableState = { phase: { at: "accounts" }, limits, said: [], txs: [] };
  let stopped = false;
  let reply: ((answer: Answer) => void) | undefined;
  let resume: (() => void) | undefined;
  let held: Promise<void> | undefined;
  let table: Awaited<ReturnType<typeof setTable>> | undefined;

  const set = (change: Partial<TableState>) => {
    if (stopped) return;
    state = { ...state, ...change };
    for (const changed of listeners) changed();
  };
  /** Take a field away. `set` cannot, because leaving it out means "no change". */
  const clear = (...fields: ("question" | "speaking" | "trouble")[]) => {
    const next = { ...state };
    for (const field of fields) delete next[field];
    state = next;
    set({});
  };
  const addTx = (what: string, hash: string) => set({ txs: [...state.txs, { what, hash }] });
  const setDeal = (change: Partial<Deal>) => {
    if (state.deal) set({ deal: { ...state.deal, ...change } });
  };

  async function askVisitor({ theirs, edge, left }: Request): Promise<Authority | undefined> {
    const { buyer } = table ?? {};
    const room = (["price", "deposit", "days"] as const).some((f) => edge[f] < limits[f]);
    // The agent already has everything there is.
    if (!buyer || !room) return undefined;
    const further = partWay(ORDER.hope, limits, FURTHER);
    const more = (["price", "deposit", "days"] as const).some((f) => edge[f] < further[f]);
    const answer = await new Promise<Answer>((answered) => {
      reply = answered;
      set({ question: { theirs, edge, left, ...(more ? { further } : {}) } });
    });
    reply = undefined;
    clear("question");
    if (answer === "no") return undefined;
    const to = answer === "further" ? further : limits;
    set({ edge: to });
    return Authority.grant(buyer.secret, to);
  }

  async function run(): Promise<void> {
    const speaker = await speakerFor(choice);
    const scenario = {
      ...CHAIRS,
      buyer: { ...CHAIRS.buyer, limits },
      seller: { ...CHAIRS.seller, limits: someSeller() },
    };
    table = await setTable(handpenny, scenario, {
      buyerSpeaker: speaker,
      sellerSpeaker: template,
      askBuyer: askVisitor,
      onProgress(progress) {
        if (progress.step !== "ready") return set({ phase: { at: progress.step } });
        const { buy, sell, hashes } = progress;
        set({ mandates: { buy, sell } });
        addTx("You sealed your limits", hashes.buy);
        addTx("The seller sealed theirs", hashes.sell);
        addTx("You let the contract take a payment", hashes.approve);
      },
    });
    const { price, deposit, days } = table.buyer.mandate.seals;
    set({
      phase: { at: "talk" },
      seals: { price: hex(price), deposit: hex(deposit), days: hex(days) },
      edge: partWay(ORDER.hope, limits, 0.5),
    });
    await converse(table.agents(), table.token);
  }

  async function converse(
    { buy, sell }: { buy: Negotiator; sell: Negotiator },
    token: TokenInfo,
  ): Promise<void> {
    const talk = haggle(buy, sell);
    let speaking: "buy" | "sell" = "buy";
    for (;;) {
      set({ speaking });
      const [next] = await Promise.all([talk.next(), wait(PACE_MS)]);
      await held;
      clear("speaking");
      if (stopped || next.done) return;
      const { by, turn, numbers, inside } = next.value;
      const { replaced } = inside;
      const line = {
        by,
        text: turn.text,
        ...(numbers && { numbers }),
        ...(replaced && { replaced }),
      };
      set({ said: [...state.said, line] });
      if (turn.walked) return set({ phase: { at: "walked", by } });
      if (turn.struck && numbers) {
        addTx("The bargain was struck", turn.struck.hash);
        const bargain = await handpenny.bargain(turn.struck.bargain);
        if (!bargain) throw new Error("the bargain did not appear on-chain");
        return set({ phase: { at: "struck" }, deal: dealFrom(bargain, numbers, token) });
      }
      speaking = by === "buy" ? "sell" : "buy";
    }
  }

  /** Something the visitor does with a struck bargain. */
  async function act(
    during: Deal["state"],
    done: Deal["state"],
    work: (id: number, owners: NonNullable<typeof table>) => Promise<void>,
  ): Promise<void> {
    const before = state.deal;
    if (!before || !table) return;
    clear("trouble");
    setDeal({ state: during });
    try {
      await work(before.id, table);
      setDeal({ state: done });
    } catch (error) {
      setDeal({ state: before.state });
      set({ trouble: sayError(error) });
    }
  }

  run().catch((error: unknown) => set({ phase: { at: "failed", message: sayError(error) } }));

  return {
    subscribe(changed) {
      listeners.add(changed);
      return () => listeners.delete(changed);
    },
    get: () => state,
    answer: (answer) => reply?.(answer),
    async hack(numbers) {
      const { edge, mandates } = state;
      if (!table || !edge || !mandates) throw new Error("the table is not ready yet");
      const { agent, secret } = table.buyer;
      const stolen = { agent, secret, edge, ...mandates };
      const verdict = await hack(handpenny, stolen, table.seller, numbers);
      if (!verdict.allowed && verdict.hash) addTx("The contract refused a thief", verdict.hash);
      return verdict;
    },
    pause(on) {
      if (on && !held) {
        held = new Promise((done) => {
          resume = done;
        });
      }
      if (!on) {
        resume?.();
        held = undefined;
      }
    },
    accept: () =>
      void act("paying", "paid", async (id, { buyer, seller }) => {
        const waybill = hashText("Waybill 118, signed at the hall");
        addTx(
          "The seller said the chairs arrived",
          (await handpenny.deliver(seller.owner, id, waybill)).hash,
        );
        addTx("You paid the rest", (await handpenny.accept(buyer.owner, id)).hash);
      }),
    object: () =>
      void act("objecting", "objected", async (id, { buyer, seller }) => {
        const waybill = hashText("Waybill 118, signed at the hall");
        addTx(
          "The seller said the chairs arrived",
          (await handpenny.deliver(seller.owner, id, waybill)).hash,
        );
        const reason = hashText("Twelve of the chairs are bent");
        addTx("You objected", (await handpenny.object(buyer.owner, id, reason)).hash);
      }),
    splitInHalf: () =>
      void act("splitting", "split", async (id, { buyer, seller }) => {
        const bargain = await handpenny.bargain(id);
        if (!bargain) throw new Error("the bargain could not be read");
        const { ledger } = await handpenny.clock();
        const half = bargain.held / 2n;
        const proposal = await handpenny.proposeSplit(buyer.owner, id, half, ledger + 60);
        addTx("You both agreed to split it", (await handpenny.settle(seller.owner, proposal)).hash);
      }),
    stop() {
      stopped = true;
      listeners.clear();
      reply?.("no");
      resume?.();
    },
  };
}

function dealFrom(bargain: Bargain, numbers: Numbers, token: TokenInfo): Deal {
  const money = (units: bigint) => `${formatAmount(units, token.decimals)} ${token.symbol}`;
  const { id, price, deposit, held } = bargain;
  return {
    id,
    numbers,
    total: money(price),
    deposit: money(deposit),
    held: money(held),
    state: "held",
  };
}
