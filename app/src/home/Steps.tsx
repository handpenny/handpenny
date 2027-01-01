/** How a contract can check a limit that nobody can read: a price axis made of hashes. */
import { useEffect, useState } from "react";

/** One step is 10 XLM here, so that the whole walk fits on the page. */
const LIMIT = 15;
const SLOTS = 19;
const xlm = (steps: number) => `${steps * 10} XLM`;

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** The seal first, and the secret number last: the order they have on the price axis. */
async function walk(): Promise<string[]> {
  let at = crypto.getRandomValues(new Uint8Array(32));
  const made = [hex(at)];
  for (let i = 0; i < LIMIT; i++) {
    at = new Uint8Array(await crypto.subtle.digest("SHA-256", at));
    made.unshift(hex(at));
  }
  return made;
}

/** What one place on the axis is, when the agent offers this much. */
function place(at: number, offer: number): string {
  if (at === 0) return "seal";
  if (at > LIMIT) return at === offer ? "none picked" : "none";
  if (at === offer) return "slip";
  return at < offer && offer <= LIMIT ? "walked" : "secret";
}

export function Steps() {
  const [offer, setOffer] = useState(12);
  const [hashes, setHashes] = useState<string[]>([]);
  useEffect(() => {
    // Without https there is no crypto.subtle. The picture works without the values.
    walk().then(setHashes, () => undefined);
  }, []);
  const hash = (at: number) => hashes[at]?.slice(0, 6) ?? "";

  return (
    <section className="part wide" aria-labelledby="steps">
      <h2 id="steps">How can a contract check a limit that nobody can read?</h2>
      <p>
        Your limit is a walk. Start from a secret number and hash it once for every step you would
        go, here one step for every 10 XLM. Where you end up is the <b className="wax">seal</b>.
        That is all the contract gets.
      </p>
      <div className="steps">
        <label htmlFor="offer">
          Your agent offers <output>{xlm(offer)}</output>
          <small>Drag along the line</small>
        </label>
        <div className="walk">
          {Array.from({ length: SLOTS }, (_, at) => (
            <i key={xlm(at)} className={place(at, offer)} />
          ))}
          <input
            id="offer"
            type="range"
            min={1}
            max={SLOTS - 1}
            value={offer}
            aria-valuetext={xlm(offer)}
            onChange={(event) => setOffer(Number(event.target.value))}
          />
        </div>
        <div className="walk-words" aria-hidden="true">
          <span>
            the seal <code>{hash(0)}</code>
          </span>
          <span>
            your secret number, at <b>{xlm(LIMIT)}</b>
          </span>
        </div>
        <p aria-live="polite">{explain(offer, hash(offer))}</p>
      </div>
      <p className="aside">
        These hashes are real. Your browser has just made them. In the contract a price can have
        10,000 steps, the percent up front has 100, and the days have 365. A seller’s walk goes the
        other way, because a seller’s limit is the lowest price.
      </p>
    </section>
  );
}

function explain(offer: number, hash: string) {
  if (offer > LIMIT) {
    return (
      <>
        <b>There is nothing to show for {xlm(offer)}.</b> It would have to be a number that hashes
        into your secret one. Nobody can find such a number: not your agent, not a thief, and not
        you. So the contract says no.
      </>
    );
  }
  const hidden = LIMIT - offer;
  return (
    <>
      <b>
        It shows the blue one{hash && ", "}
        {hash && <code>{hash}</code>}.
      </b>{" "}
      The contract hashes it {offer === 1 ? "once" : `${offer} times`}, lands on your seal, and
      knows that you allowed {xlm(offer)}.{" "}
      {hidden > 0
        ? `The ${hidden === 1 ? "one" : hidden} past it ${hidden === 1 ? "stays" : "stay"} hidden. Hashing only goes one way, so nobody can work out how many there are, or if there are any.`
        : "This is as far as you would go. Nobody can tell that either, because hashing only goes one way."}
    </>
  );
}
