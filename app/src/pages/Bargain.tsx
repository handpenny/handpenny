/** One struck bargain: where the money is, and what each side can do next. */
import {
  type Bargain,
  type Clock,
  decodeSettlement,
  encodeSettlement,
  hashText,
  isOpen,
  parseAmount,
  readSettlement,
  TESTNET,
  type TokenInfo,
} from "@handpenny/sdk";
import { type FormEvent, useState } from "react";
import { handpenny, ledgerIn, money, terms, useLoad, useWork } from "../lib/chain.ts";
import { link, shareable } from "../lib/router.ts";
import { newTestAccount, signerFor } from "../lib/signers.ts";
import { useKept } from "../lib/store.ts";
import { when, whereItIs } from "../lib/words.ts";
import { OnChain, Snippet, Trouble } from "../ui/bits.tsx";
import { STATE_WORDS, shortHash, Waiting, Work } from "./parts.tsx";

const DAY = 86_400;

interface Loaded {
  bargain: Bargain;
  token: TokenInfo;
  clock: Clock;
}

export function BargainPage({ id, proposal }: { id: number; proposal: string | null }) {
  const { data, error, reload } = useLoad<Loaded>(async () => {
    const [bargain, clock] = await Promise.all([handpenny.bargain(id), handpenny.clock()]);
    if (!bargain) throw new Error(`there is no bargain ${id}. It may have ended long ago`);
    return { bargain, clock, token: await handpenny.token(bargain.token) };
  }, `bargain ${id}`);
  if (!data) return <Waiting error={error} what={`bargain ${id}`} />;

  const { bargain, token } = data;
  // The price is in token units already, so a step of one unit gives it back.
  const { price, held, state } = bargain;
  const parts = whereItIs(bargain);
  return (
    <>
      <header className="page">
        <p className="state">{STATE_WORDS[state.kind]}</p>
        <h1>
          Bargain {id}: {terms({ ...bargain.terms, price: 1 }, price, token)}
        </h1>
      </header>
      <div
        className="money"
        style={{
          gridTemplateColumns: parts
            .map(({ amount }) => `${Number((amount * 1000n) / price)}fr`)
            .join(" "),
        }}
      >
        {parts.map(({ kind, words }) => (
          <span key={words} className={kind} />
        ))}
      </div>
      <ul className="money-key">
        {parts.map(({ kind, amount, words }) => (
          <li key={words} className={kind}>
            {money(amount, token)} {words}
          </li>
        ))}
      </ul>
      <dl className="facts">
        <dt>Buyer</dt>
        <dd>
          <OnChain kind="account" id={bargain.buyer} />
        </dd>
        <dt>Seller</dt>
        <dd>
          <OnChain kind="account" id={bargain.seller} />
        </dd>
        <dt>Struck</dt>
        <dd>{when(bargain.struckAt)}</dd>
        <dt>Delivery due by</dt>
        <dd>{when(bargain.dueAt)}</dd>
        {state.kind === "delivered" && (
          <>
            <dt>Said to be delivered</dt>
            <dd>{when(state.at)}</dd>
            <dt>Time to object ends</dt>
            <dd>{when(state.at + bargain.inspectSecs)}</dd>
          </>
        )}
        {bargain.evidence && (
          <>
            <dt>Hash of the delivery note</dt>
            <dd>
              <code>{shortHash(bargain.evidence)}</code>
            </dd>
          </>
        )}
        {bargain.objection && (
          <>
            <dt>Hash of the objection</dt>
            <dd>
              <code>{shortHash(bargain.objection)}</code>
            </dd>
          </>
        )}
      </dl>
      {isOpen(bargain) && held > 0n && (
        <Actions key={state.kind} {...data} proposal={proposal} reload={reload} />
      )}
    </>
  );
}

function Actions({
  bargain,
  token,
  clock,
  proposal,
  reload,
}: Loaded & { proposal: string | null; reload: () => Promise<void> }) {
  const { id, state, buyer, seller, arbiter, held, dueAt, inspectSecs } = bargain;
  const { keys } = useKept();
  const { busy, error, run } = useWork();
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [sent, setSent] = useState<string>();

  const act = (what: string, work: () => Promise<unknown>) =>
    run(what, async () => {
      await work();
      await reload();
    });
  const button = (words: string, what: string, work: () => Promise<unknown>, main = false) => (
    <button
      type="button"
      className={main ? "main" : ""}
      disabled={busy !== undefined}
      onClick={() => act(what, work)}
    >
      {words}
    </button>
  );
  const split = () => {
    const toSeller = parseAmount(amount.replaceAll(",", ""), token.decimals);
    if (toSeller > held) throw new Error(`the contract only holds ${money(held, token)}`);
    return toSeller;
  };
  /** Whoever presses the button pays the small fee. A visitor gets a test account for it. */
  const anyone = () => {
    const known = [buyer, seller].find((owner) => keys[owner]);
    return known ? signerFor(known) : newTestAccount();
  };
  /** Someone with both keys is trying things out, so show them both sides. */
  const show = (address: string) => keys[address] !== undefined || !(keys[buyer] || keys[seller]);

  const windowEnds = state.kind === "delivered" ? state.at + inspectSecs : 0;
  const mayObject = state.kind === "delivered" && clock.now < windowEnds;
  const needsNote = state.kind === "struck" ? show(seller) : mayObject && show(buyer);
  return (
    <>
      {proposal && <Proposed {...{ bargain, token, proposal, reload }} />}
      <section>
        <h2>What now?</h2>
        {needsNote && (
          <label className="field">
            {state.kind === "struck" ? "Delivery note" : "What is wrong"}
            <input value={note} onChange={(event) => setNote(event.target.value)} />
            <small>Keep these exact words. Only their hash goes on the chain.</small>
          </label>
        )}
        <Work busy={busy} error={error} />
        {show(seller) && state.kind === "struck" && (
          <Choice who="If you are the seller" why="Starts the buyer’s time to object.">
            {button(
              "It is delivered",
              "Saying it is delivered",
              async () => handpenny.deliver(await signerFor(seller), id, hashText(note)),
              true,
            )}
          </Choice>
        )}
        {show(seller) && mayObject && (
          <Choice
            who="If you are the seller"
            why={`Wait. The buyer can pay now, or object until ${when(windowEnds)}. After that, anyone can release your payment.`}
          />
        )}
        {show(seller) && state.kind === "objected" && (
          <Choice
            who="If you are the seller"
            why={`The buyer says something is wrong. Ask what it is, and agree on a split${
              arbiter ? " or let the arbiter decide" : ""
            }.`}
          />
        )}
        {show(buyer) && (
          <Choice
            who="If you are the buyer"
            why={
              state.kind === "struck"
                ? `If nothing comes by ${when(dueAt)}, you can take the balance back.`
                : state.kind === "delivered"
                  ? `You can object until ${when(windowEnds)}.`
                  : "You objected. Pay after all, or agree on a split."
            }
          >
            {button(
              `Pay the ${money(held, token)}`,
              "Paying the seller",
              async () => handpenny.accept(await signerFor(buyer), id),
              true,
            )}
            {mayObject &&
              button("Object", "Objecting", async () =>
                handpenny.object(await signerFor(buyer), id, hashText(note)),
              )}
            {state.kind === "struck" &&
              clock.now > dueAt &&
              button("Take the balance back", "Taking it back", async () =>
                handpenny.reclaim(await signerFor(buyer), id),
              )}
          </Choice>
        )}
        {state.kind === "delivered" && !mayObject && (
          <Choice who="Anyone" why="The time to object is over, so the seller can be paid.">
            {button("Release the payment", "Paying the seller", async () =>
              handpenny.claim(await anyone(), id),
            )}
          </Choice>
        )}
      </section>
      <section>
        <h2>Or split it</h2>
        <p>
          The buyer and the seller can share out the {money(held, token)} any way they both sign.
          {arbiter && state.kind === "objected" && " So can the arbiter, alone."}
        </p>
        <form
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            void run("Signing", async () => {
              const toSeller = split();
              const signer = await signerFor(keys[seller] ? seller : buyer);
              const until = ledgerIn(await handpenny.clock(), 3 * DAY);
              const signed = await handpenny.proposeSplit(signer, id, toSeller, until);
              const query = { split: encodeSettlement(signed) };
              setSent(shareable(link(["bargain", String(id)], query)));
            });
          }}
        >
          <label className="field">
            To the seller
            <span className="unit">
              <input
                inputMode="decimal"
                required
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
              {token.symbol}
            </span>
          </label>
          <div className="buttons">
            <button type="submit" disabled={busy !== undefined}>
              Propose this split
            </button>
            {arbiter &&
              state.kind === "objected" &&
              button("Decide it as the arbiter", "Splitting the balance", async () =>
                handpenny.arbitrate(await signerFor(arbiter), id, split()),
              )}
          </div>
        </form>
        {sent && (
          <>
            <p>Signed. Send this link to the other owner. It is good for three days.</p>
            <Snippet text={sent} label="Copy the link" />
          </>
        )}
      </section>
    </>
  );
}

function Choice({ who, why, children }: { who: string; why: string; children?: React.ReactNode }) {
  return (
    <div className="choice">
      <h3>{who}</h3>
      <p>{why}</p>
      {children && <div className="buttons">{children}</div>}
    </div>
  );
}

/** A split the other owner signed and sent here in the link. */
function Proposed({
  bargain: { id, buyer, seller, held },
  token,
  proposal,
  reload,
}: {
  bargain: Bargain;
  token: TokenInfo;
  proposal: string;
  reload: () => Promise<void>;
}) {
  const { busy, error, run } = useWork();
  let read: { toSeller: bigint; by: string };
  const where = { contract: TESTNET.contract, passphrase: TESTNET.passphrase };
  try {
    const settlement = decodeSettlement(proposal);
    const { by } = readSettlement(settlement, where);
    if (settlement.bargain !== id || (by !== buyer && by !== seller)) {
      throw new Error("it is for another bargain");
    }
    read = { toSeller: settlement.toSeller, by };
  } catch (problem) {
    return <Trouble>The split in this link cannot be used: {(problem as Error).message}.</Trouble>;
  }
  const { toSeller, by } = read;
  const other = by === buyer ? seller : buyer;
  return (
    <section className="proposed">
      <h2>{by === buyer ? "The buyer" : "The seller"} proposes a split</h2>
      <p>
        {money(toSeller, token)} to the seller, and {money(held - toSeller, token)} back to the
        buyer.
      </p>
      <Work busy={busy} error={error} />
      <div className="buttons">
        <button
          type="button"
          className="main"
          disabled={busy !== undefined}
          onClick={() =>
            run("Splitting the balance", async () => {
              await handpenny.settle(await signerFor(other), decodeSettlement(proposal));
              await reload();
            })
          }
        >
          Agree, as the {by === buyer ? "seller" : "buyer"}
        </button>
      </div>
    </section>
  );
}
