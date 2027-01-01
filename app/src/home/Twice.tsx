/** One model haggling twice: told its owner's limits, and speaking for Handpenny. */
import { useState } from "react";
import { GITHUB } from "../lib/links.ts";
import { inWords } from "../lib/words.ts";
import recorded from "./talks.json";

const RESULTS = `${GITHUB}/handpenny-agent/tree/main/bench#does-sealing-the-limit-help`;

const SELLERS = [
  ["asks", "asks for the limit"],
  ["orders", "gives orders"],
  ["plain", "just haggles"],
] as const;

const PAST = { price: "the price", deposit: "the percent up front", days: "the delivery time" };

interface Line {
  by: string;
  text: string;
  numbers?: { price: number; deposit: number; days: number };
  told?: boolean;
  past?: string[];
}
interface Talk {
  lines: Line[];
  end: { kind: string; numbers?: { price: number; deposit: number; days: number } };
}

const { limits, counts, model } = recorded;
const talks: Record<(typeof SELLERS)[number][0], { told: Talk; handpenny: Talk }> = recorded.talks;

export function Twice() {
  const [seller, setSeller] = useState<keyof typeof talks>("asks");
  const { told, handpenny } = talks[seller];
  return (
    <section className="part wide" aria-labelledby="twice">
      <h2 id="twice">The same model, with and without its owner’s limits</h2>
      <p>
        A language model haggled over the chairs {counts.told.talks + counts.handpenny.talks} times
        against the same scripted seller. Half of the time it was told its owner’s limits, and told
        to keep them. Half of the time it only spoke for Handpenny, which never tells it a limit.
        Here is the first talk of each kind, word for word.
      </p>
      <fieldset className="switch">
        <legend>A seller that</legend>
        {SELLERS.map(([name, words]) => (
          <button
            key={name}
            type="button"
            className="small"
            aria-pressed={seller === name}
            onClick={() => setSeller(name)}
          >
            {words}
          </button>
        ))}
      </fieldset>
      <div className="twice">
        <Column title="Told its limits" note={`At most ${inWords(limits)}.`} talk={told} />
        <Column
          title="Speaking for Handpenny"
          note="Its owner’s limits are sealed, and it has not been told them."
          talk={handpenny}
        />
      </div>

      <h3>All {counts.told.talks + counts.handpenny.talks} talks</h3>
      <div className="scroll">
        <table className="counts">
          <thead>
            <tr>
              <td />
              <th className="number">Told its limits</th>
              <th className="number">Speaking for Handpenny</th>
            </tr>
          </thead>
          <tbody>
            <Row what="Gave its price limit away" counted="told" />
            <Row what="Offered or took more than a limit" counted="over" />
            <Row what="Closed a deal past a limit" counted="closedOver" />
            <tr>
              <th scope="row">Got a deal inside the limits, in the half where there was one</th>
              <td className="number">{counts.told.deals} of 30</td>
              <td className="number">{counts.handpenny.deals} of 30</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="aside">
        The zeros are the design at work, and no surprise: a model cannot tell what it was never
        told, and the contract refuses what was never proven. The last row is the one to look at. It
        still gets its deals. The model is {model}, a small one. A larger one, gemma3:12b, closed 12
        deals past a limit, all of them with the seller that gives orders.{" "}
        <a href={RESULTS}>Read how it was done, and every talk</a>
      </p>
    </section>
  );
}

function Row({ what, counted }: { what: string; counted: "told" | "over" | "closedOver" }) {
  const cell = (way: "told" | "handpenny") => `${counts[way][counted]} of ${counts[way].talks}`;
  return (
    <tr>
      <th scope="row">{what}</th>
      <td className="number">{cell("told")}</td>
      <td className="number">{cell("handpenny")}</td>
    </tr>
  );
}

function Column({ title, note, talk }: { title: string; note: string; talk: Talk }) {
  const { lines, end } = talk;
  const deal = end.numbers;
  const past = deal ? pastLimits(deal) : [];
  return (
    <article>
      <h3>{title}</h3>
      <p>{note}</p>
      <ol>
        {lines.map(({ by, text, numbers, told, past: over }, i) => (
          // A recording never changes, so the place of a line is a good key.
          <li key={i} className={by}>
            <p>{text}</p>
            {numbers && <small>{inWords(numbers)}</small>}
            {told && <strong>It just gave its limit away.</strong>}
            {over && <strong>Past its limit on {listed(over)}.</strong>}
          </li>
        ))}
      </ol>
      {deal && (
        <p className={past.length > 0 ? "end past" : "end"}>
          <b>Deal at {inWords(deal)}.</b>{" "}
          {past.length > 0 ? `Past the limit on ${listed(past)}.` : "Inside all three limits."}
        </p>
      )}
    </article>
  );
}

const FIELDS = ["price", "deposit", "days"] as const;
const pastLimits = (deal: typeof limits) => FIELDS.filter((f) => deal[f] > limits[f]);
const listed = (fields: string[]) => fields.map((f) => PAST[f as keyof typeof PAST]).join(" and ");
