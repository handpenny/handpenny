/** The table itself: your limits on the left, what is happening on the right. */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  FIRST_LIMITS,
  type LiveTable,
  ORDER,
  type Question,
  type SpeakerChoice,
  type TableState,
} from "../demo/state.ts";
import { inWords, LIMIT_WORDS, plural, sayError, short, xlm } from "../lib/words.ts";
import { Busy, OnChain, Trouble } from "../ui/bits.tsx";
import { Hack } from "./Hack.tsx";
import { Rail } from "./Rail.tsx";
import { ready, SpeakerPicker } from "./Speaker.tsx";

const RAILS = [
  { field: "price", label: "Price", step: 10, show: xlm },
  { field: "deposit", label: "Up front", step: 5, show: (v: number) => `${v}%` },
  { field: "days", label: "Delivery", step: 1, show: (v: number) => plural(v, "day") },
] as const;

const never = () => () => undefined;

export function Table() {
  const [limits, setLimits] = useState(FIRST_LIMITS);
  const [choice, setChoice] = useState<SpeakerChoice>({ kind: "template" });
  const [table, setTable] = useState<LiveTable>();
  const [loading, setLoading] = useState(false);
  const [trouble, setTrouble] = useState<string>();

  const before: TableState = { phase: { at: "limits" }, limits, said: [], txs: [] };
  const live = useSyncExternalStore(table?.subscribe ?? never, table?.get ?? (() => undefined));
  const state = live ?? before;
  useEffect(() => () => table?.stop(), [table]);

  const start = async () => {
    setLoading(true);
    setTrouble(undefined);
    try {
      const { startTable } = await import("../demo/engine.ts");
      setTable(startTable(limits, choice));
    } catch (error) {
      setTrouble(sayError(error));
    }
    setLoading(false);
  };
  const again = () => setTable(undefined);

  const last = (side: "buy" | "sell") => state.said.findLast((line) => line.by === side)?.numbers;
  const open = state.phase.at === "limits";
  return (
    <section className="cloth" aria-label="Try it">
      <div className="yours">
        <h2>{ORDER.name}</h2>
        <p>{ORDER.details}</p>
        {RAILS.map(({ field, label, step, show }) => (
          <Rail
            key={field}
            label={label}
            limitLabel={LIMIT_WORDS.buy[field]}
            from={ORDER.hope[field]}
            to={ORDER.ask[field]}
            step={step}
            show={show}
            limit={state.limits[field]}
            edge={state.edge?.[field]}
            ours={state.deal?.numbers[field] ?? last("buy")?.[field]}
            theirs={state.deal?.numbers[field] ?? last("sell")?.[field]}
            {...(open ? { onLimit: (v: number) => setLimits({ ...limits, [field]: v }) } : {})}
          />
        ))}
        <ul className="legend">
          <li className="seal">Your limit. Only you can see it</li>
          {!open && <li className="buy">Your agent’s offer</li>}
          {!open && <li className="sell">The seller’s offer</li>}
          {state.edge && <li className="reach">How far your agent may go now</li>}
        </ul>
        {state.seals && <Seals seals={state.seals} />}
        {table && state.edge && state.phase.at === "talk" && (
          <Hack table={table} limits={state.limits} edge={state.edge} />
        )}
      </div>

      <div className="stage">
        {open ? (
          <div className="start">
            <h3>You are the buyer. How far would you go?</h3>
            <p>
              Slide each seal to your limit. Your limits are locked into a Stellar contract as
              hashes, so the seller cannot read them. Your agent is not told them either.
            </p>
            <SpeakerPicker choice={choice} onChoice={setChoice} />
            {trouble && <Trouble>{trouble}</Trouble>}
            <button
              type="button"
              className="main"
              disabled={loading || !ready(choice)}
              onClick={start}
            >
              {loading ? <Busy /> : "Seal my limits and send my agent"}
            </button>
            <p className="aside">
              This runs on Stellar’s test network with play money. It takes about a minute, and
              needs no wallet and no account.
            </p>
          </div>
        ) : (
          table && <Stage state={state} table={table} again={again} />
        )}
      </div>
    </section>
  );
}

function Stage({
  state,
  table,
  again,
}: {
  state: TableState;
  table: LiveTable;
  again: () => void;
}) {
  const { phase, said, speaking, question, txs } = state;
  const end = useRef<HTMLDivElement>(null);
  const moved = `${said.length} ${phase.at} ${question ? "asking" : ""} ${state.deal?.state ?? ""}`;
  // Follow the conversation as it grows, unless the visitor is looking at something far from it.
  useEffect(() => {
    const last = end.current;
    if (moved && last && last.getBoundingClientRect().top < innerHeight * 1.6) {
      last.scrollIntoView({ block: "nearest" });
    }
  }, [moved]);

  return (
    <div className="talk">
      {said.length === 0 && phase.at !== "failed" && <Setup at={phase.at} />}
      <ol aria-live="polite" aria-label="What the agents say">
        {said.map((line, i) => (
          // Lines are only ever added at the end, so their place is a good key.
          <li key={i} className={line.by}>
            <b>{line.by === "buy" ? "Your agent" : "The seller’s agent"}</b>
            <p>{line.text}</p>
            {line.numbers && <small className="signed">signed: {inWords(line.numbers)}</small>}
            {line.replaced && <small>The guard changed its words, because {line.replaced}.</small>}
          </li>
        ))}
        {speaking && said.length > 0 && !question && (
          <li className={`${speaking} typing`}>
            <b>{speaking === "buy" ? "Your agent" : "The seller’s agent"}</b>
            <Busy />
          </li>
        )}
      </ol>
      {question && <Ask question={question} table={table} />}
      {state.deal && <Struck state={state} table={table} again={again} />}
      {phase.at === "walked" && (
        <div className="card">
          <h3>No bargain</h3>
          <p>
            {phase.by === "buy"
              ? "Your agent went as far as you let it and then left. Nothing was paid."
              : "The seller’s agent had nothing left to give and left. Nothing was paid."}
          </p>
          <div className="buttons">
            <button type="button" className="main" onClick={again}>
              Try other limits
            </button>
          </div>
        </div>
      )}
      {phase.at === "failed" && (
        <div className="card">
          <h3>That did not work</h3>
          <Trouble>{phase.message}</Trouble>
          <div className="buttons">
            <button type="button" className="main" onClick={again}>
              Start again
            </button>
          </div>
        </div>
      )}
      {txs.length > 0 && phase.at !== "talk" && (
        <details className="txs">
          <summary>{plural(txs.length, "transaction")} on Stellar’s test network</summary>
          <ul>
            {txs.map(({ what, hash }) => (
              <li key={hash}>
                <OnChain kind="tx" id={hash}>
                  {what}
                </OnChain>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div ref={end} className="end" />
    </div>
  );
}

const STEPS = [
  ["accounts", "Making four test accounts: you, the seller, and an agent each"],
  ["mandates", "Sealing both owners’ limits in the contract"],
  ["talk", "Sending the agents in"],
] as const;

function Setup({ at }: { at: TableState["phase"]["at"] }) {
  const now = STEPS.findIndex(([step]) => step === at);
  return (
    <ol className="setup" aria-label="Getting ready">
      {STEPS.map(([step, words], i) => (
        <li key={step} className={i < now ? "done" : i === now ? "now" : ""}>
          {words}
          {i === now && <Busy />}
        </li>
      ))}
    </ol>
  );
}

function Ask({
  question: { theirs, edge, further, left },
  table,
}: {
  question: Question;
  table: LiveTable;
}) {
  return (
    <section className="card ask" aria-label="Your agent asks for more room">
      <h3>Your agent needs more room</h3>
      <dl>
        <dt>They want</dt>
        <dd>{inWords(theirs)}</dd>
        <dt>It may go to</dt>
        <dd>{inWords(edge)}</dd>
      </dl>
      <p>
        It has {plural(left, "offer")} left. It does not know whether you would go further. To allow
        more, you send it a proof. That needs no transaction.
      </p>
      <div className="buttons">
        {further && (
          <button type="button" className="main" onClick={() => table.answer("further")}>
            Up to {inWords(further)}
          </button>
        )}
        <button type="button" className={further ? "" : "main"} onClick={() => table.answer("all")}>
          Up to my limit
        </button>
        <button type="button" onClick={() => table.answer("no")}>
          No
        </button>
      </div>
    </section>
  );
}

function Struck({
  state: { deal, limits, trouble },
  table,
  again,
}: {
  state: TableState;
  table: LiveTable;
  again: () => void;
}) {
  if (!deal) return null;
  const { numbers, deposit, held, state } = deal;
  const busy = state === "paying" || state === "objecting" || state === "splitting";
  const over = state === "paid" || state === "split";
  return (
    <div className="card struck">
      <h3>
        Bargain {deal.id}: {inWords(numbers)}
      </h3>
      <div
        className="money"
        style={{ gridTemplateColumns: `${numbers.deposit}fr ${100 - numbers.deposit}fr` }}
      >
        <span className="paid" />
        <span className={state === "paid" ? "paid" : state === "split" ? "split" : "held"} />
      </div>
      <p>
        {deposit} went to the seller at the handshake. That first payment is the <i>handpenny</i>.{" "}
        {state === "paid" && `The other ${held} followed when you accepted the chairs.`}
        {state === "split" && `The other ${held} was split in half, as you both agreed.`}
        {!over && `The contract holds the other ${held}.`}
      </p>
      <p>You would have gone as far as {inWords(limits)}. The seller still does not know that.</p>
      {(state === "objected" || state === "splitting") && (
        <p>You objected, so the clock has stopped. The money stays put until you two agree.</p>
      )}
      {trouble && <Trouble>{trouble}</Trouble>}
      <div className="buttons">
        {(state === "held" || state === "paying") && (
          <button type="button" className="main" disabled={busy} onClick={table.accept}>
            {state === "paying" ? <Busy /> : "The chairs arrived. Pay the rest"}
          </button>
        )}
        {(state === "held" || state === "objecting") && (
          <button type="button" disabled={busy} onClick={table.object}>
            {state === "objecting" ? <Busy /> : "Twelve are bent. Object"}
          </button>
        )}
        {(state === "objected" || state === "splitting") && (
          <button type="button" className="main" disabled={busy} onClick={table.splitInHalf}>
            {state === "splitting" ? <Busy /> : "Agree to split it in half"}
          </button>
        )}
        {over && (
          <button type="button" className="main" onClick={again}>
            Try other limits
          </button>
        )}
      </div>
    </div>
  );
}

/** What the chain shows of the limits. */
function Seals({ seals }: { seals: NonNullable<TableState["seals"]> }) {
  return (
    <div className="seals">
      <p>This is all that anyone else sees of your limits:</p>
      <code>{short(seals.price)}</code> <code>{short(seals.deposit)}</code>{" "}
      <code>{short(seals.days)}</code>
    </div>
  );
}
