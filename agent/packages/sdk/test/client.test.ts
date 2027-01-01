/** What the client does when public servers are having a bad day. Nothing here goes online. */
import {
  Asset,
  Keypair,
  Operation,
  rpc,
  type Transaction,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Handpenny, keypairSigner } from "../src/client.ts";
import { NoAnswer } from "../src/errors.ts";
import { TESTNET } from "../src/network.ts";

const ADA = "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** What a server at this ledger says about an account whose last transaction was in it. */
const account = (ledger: number) =>
  ({
    latestLedger: ledger,
    entries: [
      {
        lastModifiedLedgerSeq: ledger,
        val: { type: "account", value: { seqNum: BigInt(ledger) } },
      },
    ],
  }) as never;

/** What a server at this ledger says about the time. */
const clock = (sequence: number, closeTime: number) =>
  ({ sequence, closeTime: String(closeTime) }) as never;

/** Run something to its end without living through its waits. */
async function hurry<T>(work: Promise<T>): Promise<T> {
  work.catch(() => undefined);
  await vi.runAllTimersAsync();
  return work;
}

describe("a busy network", () => {
  it("is asked again until it answers", async () => {
    const handpenny = new Handpenny(TESTNET);
    const ask = vi.spyOn(handpenny.rpc, "getLatestLedger");
    for (let i = 0; i < 6; i++) ask.mockRejectedValueOnce(new Error("503"));
    ask.mockResolvedValueOnce(clock(7, 1_800_000_000));
    expect(await hurry(handpenny.clock())).toEqual({ ledger: 7, now: 1_800_000_000 });
  });

  it("is given up on in the end, with a sentence a person can read", async () => {
    const handpenny = new Handpenny(TESTNET);
    vi.spyOn(handpenny.rpc, "getLatestLedger").mockRejectedValue(new Error("503"));
    const failed = await hurry(handpenny.clock()).catch((error: unknown) => error);
    expect(failed).toBeInstanceOf(NoAnswer);
    expect(failed).toMatchObject({ message: "The Stellar network did not answer.", detail: "503" });
  });

  it("is not asked again when the question was wrong", async () => {
    const handpenny = new Handpenny(TESTNET);
    const ask = vi.spyOn(handpenny.rpc, "getLatestLedger").mockRejectedValue({ code: -32602 });
    await expect(hurry(handpenny.clock())).rejects.toThrow("did not answer");
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe("Friendbot", () => {
  it("counts as done when the account is there, whatever it said", async () => {
    const handpenny = new Handpenny(TESTNET);
    const fund = vi.spyOn(handpenny.rpc, "fundAddress");
    fund.mockRejectedValue(new Error("account already funded to starting balance"));
    vi.spyOn(handpenny.rpc, "getLedgerEntries")
      .mockResolvedValueOnce({ latestLedger: 1, entries: [] })
      .mockResolvedValue(account(2));
    await hurry(handpenny.fund(ADA));
    expect(fund).toHaveBeenCalledTimes(2);
  });

  it("fails when the account never turns up", async () => {
    const handpenny = new Handpenny(TESTNET);
    vi.spyOn(handpenny.rpc, "fundAddress").mockRejectedValue(new Error("502"));
    vi.spyOn(handpenny.rpc, "getLedgerEntries").mockResolvedValue({ latestLedger: 1, entries: [] });
    await expect(hurry(handpenny.fund(ADA))).rejects.toThrow("did not answer");
  });
});

describe("a transaction that the network loses", () => {
  const { NOT_FOUND, SUCCESS } = rpc.Api.GetTransactionStatus;
  const pay = Operation.payment({ destination: ADA, asset: Asset.native(), amount: "1" });
  const done = { status: SUCCESS, ledger: 11, resultXdr: { feeCharged: 100n } };
  /** Send one payment, while `look` says what becomes of it. */
  function sendWhile(look: (looks: number) => object) {
    const handpenny = new Handpenny(TESTNET);
    vi.spyOn(handpenny.rpc, "getLedgerEntries").mockResolvedValue(account(10));
    vi.spyOn(handpenny.rpc, "getLatestLedger").mockResolvedValue(clock(10, 1_800_000_000));
    const send = vi.spyOn(handpenny.rpc, "sendTransaction");
    send.mockResolvedValue({ status: "PENDING", hash: "ab" } as never);
    let looks = 0;
    vi.spyOn(handpenny.rpc, "getTransaction").mockImplementation(
      async () => look(++looks) as never,
    );
    const sent = hurry(handpenny.transact(keypairSigner(Keypair.random()), [pay]));
    return { sent, envelopes: () => send.mock.calls.map(([tx]) => tx.toXDR()) };
  }

  it("is sent again, and the same one", async () => {
    const waiting = { status: NOT_FOUND, latestLedgerCloseTime: 0 };
    const { sent, envelopes } = sendWhile((looks) => (looks > 12 ? done : waiting));
    await expect(sent).resolves.toMatchObject({ ledger: 11 });
    expect(envelopes()).toHaveLength(2);
    expect(new Set(envelopes()).size).toBe(1);
  });

  it("is made anew once it has run out", async () => {
    const late = { status: NOT_FOUND, latestLedgerCloseTime: 4_000_000_000 };
    const { sent, envelopes } = sendWhile((looks) => (looks > 1 ? done : late));
    await expect(sent).resolves.toMatchObject({ ledger: 11 });
    expect(envelopes()).toHaveLength(2);
  });

  it("is given up on after a few", async () => {
    const late = { status: NOT_FOUND, latestLedgerCloseTime: 4_000_000_000 };
    const { sent, envelopes } = sendWhile(() => late);
    await expect(sent).rejects.toThrow("ran out before it was included");
    expect(envelopes()).toHaveLength(3);
  });

  it("has three minutes by the network's clock, whatever this computer's says", async () => {
    vi.setSystemTime(new Date("2026-12-31"));
    const { sent, envelopes } = sendWhile(() => done);
    await sent;
    const tx = TransactionBuilder.fromXDR(envelopes()[0] ?? "", TESTNET.passphrase) as Transaction;
    expect(tx.timeBounds).toEqual({ minTime: "0", maxTime: String(1_800_000_000 + 180) });
  });
});

describe("a server that is a ledger behind", () => {
  /** A client that has just had a transaction in ledger 11, and asks servers that are at 10 first. */
  async function justWrote() {
    const handpenny = new Handpenny(TESTNET);
    const { rpc: server } = handpenny;
    const read = vi.spyOn(server, "getLedgerEntries").mockResolvedValue(account(10));
    vi.spyOn(server, "getLatestLedger")
      .mockResolvedValueOnce(clock(10, 1_800_000_000))
      .mockResolvedValue(clock(11, 1_800_000_005));
    const send = vi.spyOn(server, "sendTransaction");
    send.mockResolvedValue({ status: "PENDING", hash: "ab" } as never);
    vi.spyOn(server, "getTransaction").mockResolvedValue({
      status: rpc.Api.GetTransactionStatus.SUCCESS,
      ledger: 11,
      resultXdr: { feeCharged: 100n },
    } as never);
    const write = () => {
      const pay = { destination: ADA, asset: Asset.native(), amount: "1" };
      return hurry(handpenny.transact(keypairSigner(Keypair.random()), [Operation.payment(pay)]));
    };
    await write();
    read.mockReset().mockResolvedValueOnce(account(10)).mockResolvedValue(account(11));
    const sent = () => (send.mock.lastCall as [Transaction])[0].sequence;
    return { handpenny, read, write, sent };
  }

  it("is not asked what we changed", async () => {
    const { handpenny, read } = await justWrote();
    await hurry(handpenny.mandate(1));
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("is not asked what time it is", async () => {
    const { handpenny } = await justWrote();
    vi.spyOn(handpenny.rpc, "getLatestLedger")
      .mockResolvedValueOnce(clock(10, 1_800_000_000))
      .mockResolvedValue(clock(11, 1_800_000_005));
    expect(await hurry(handpenny.clock())).toEqual({ ledger: 11, now: 1_800_000_005 });
  });

  it("does not make us use a sequence number twice", async () => {
    const { write, sent } = await justWrote();
    expect(sent()).toBe("11");
    await write();
    expect(sent()).toBe("12");
  });
});
