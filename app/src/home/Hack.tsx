/** "What if my agent is hacked?" Lets the visitor be the thief. */
import type { Numbers } from "@handpenny/sdk";
import { useEffect, useRef, useState } from "react";
import type { LiveTable, Verdict } from "../demo/state.ts";
import { inWords, sayError } from "../lib/words.ts";
import { Busy, OnChain, Trouble } from "../ui/bits.tsx";

type Result = { numbers: Numbers; verdict: Verdict } | { error: string };

export function Hack({
  table,
  limits,
  edge,
}: {
  table: LiveTable;
  limits: Numbers;
  edge: Numbers;
}) {
  const [open, setOpen] = useState(false);
  const [numbers, setNumbers] = useState<Numbers>({ ...edge, price: limits.price + 300 });
  const [asking, setAsking] = useState(false);
  const [result, setResult] = useState<Result>();

  const answer = useRef<HTMLDivElement>(null);
  // Bring a new answer into view.
  useEffect(() => {
    if (open || result) answer.current?.scrollIntoView({ block: "nearest" });
  }, [open, result]);

  const toggle = (on: boolean) => {
    table.pause(on);
    setOpen(on);
  };
  const ask = async () => {
    setAsking(true);
    setResult(undefined);
    try {
      setResult({ numbers, verdict: await table.hack(numbers) });
    } catch (error) {
      setResult({ error: sayError(error) });
    }
    setAsking(false);
  };

  if (!open) {
    return (
      <button type="button" className="quiet" onClick={() => toggle(true)}>
        What if my agent is hacked?
      </button>
    );
  }
  const number = (field: keyof Numbers, label: string, scale: number, most: number) => (
    <label className="field">
      {label}
      <input
        type="number"
        min={field === "price" ? 1 / scale : 0}
        max={most / scale}
        step={1 / scale}
        value={numbers[field] / scale}
        onChange={(event) => {
          const value = Math.round(Number(event.target.value) * scale);
          setNumbers({ ...numbers, [field]: Math.min(most, Math.max(0, value)) });
        }}
      />
    </label>
  );
  return (
    <section className="hack" aria-label="What if my agent is hacked?">
      <h3>You are the thief now</h3>
      <p>
        You have stolen the agent’s key and everything it knows, and the seller is in on it. Pick a
        deal, and sign it. The agents wait while you try.
      </p>
      <div className="fields">
        {number("price", "Price in XLM", 10, 10_000)}
        {number("deposit", "Percent up front", 1, 100)}
        {number("days", "Days to wait", 1, 365)}
      </div>
      <div className="buttons">
        <button type="button" className="danger" disabled={asking} onClick={ask}>
          {asking ? <Busy /> : "Sign it and send it to the contract"}
        </button>
        <button type="button" className="quiet" onClick={() => toggle(false)}>
          Back to the haggling
        </button>
      </div>
      <div aria-live="polite" ref={answer}>
        {result && "error" in result && <Trouble>{result.error}</Trouble>}
        {result && "verdict" in result && <Outcome {...result} edge={edge} />}
      </div>
    </section>
  );
}

function Outcome({
  numbers,
  verdict,
  edge,
}: {
  numbers: Numbers;
  verdict: Verdict;
  edge: Numbers;
}) {
  if (verdict.allowed) {
    return (
      <p className="verdict">
        <b>This would work.</b> You told your agent it may go up to {inWords(edge)}, so a thief can
        go that far too, and no further. Try something past it.
      </p>
    );
  }
  return (
    <p className="verdict refused">
      <b>Refused.</b> {verdict.message}{" "}
      <small>
        Contract error {verdict.code}, {verdict.name}.
      </small>
      {verdict.hash && (
        <>
          <br />
          <OnChain kind="tx" id={verdict.hash}>
            Your attempt is on the ledger, marked as failed
          </OnChain>
        </>
      )}
      {verdict.within && (
        <>
          <br />
          You would have agreed to {inWords(numbers)} yourself. But your agent was never given the
          proof for it, so the thief has none to steal.
        </>
      )}
    </p>
  );
}
