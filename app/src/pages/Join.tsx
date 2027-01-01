/** Answer someone's mandate: the same goods and rules, from the other side. */
import { hashText } from "@handpenny/sdk";
import { handpenny, useLoad } from "../lib/chain.ts";
import { Trouble } from "../ui/bits.tsx";
import { Open } from "./Open.tsx";
import { Waiting } from "./parts.tsx";

const same = (a: Uint8Array, b: Uint8Array) => a.every((byte, i) => byte === b[i]);

export function Join({ id, brief }: { id: number; brief: string | null }) {
  const { data, error } = useLoad(async () => {
    const mandate = await handpenny.mandate(id);
    if (!mandate) throw new Error(`there is no mandate ${id}`);
    return { mandate, token: await handpenny.token(mandate.table.token) };
  }, `join ${id}`);
  if (!data) return <Waiting error={error} what={`mandate ${id}`} />;

  const { mandate, token } = data;
  const problem = () => {
    if (!brief) return "This link has lost its description. Ask for it again.";
    if (!same(hashText(brief), mandate.table.brief)) {
      return "The description in this link is not the one on the chain. Do not use it.";
    }
    if (mandate.state.kind !== "open") return "This mandate was already used or closed.";
    if (mandate.expiresAt * 1000 < Date.now()) return "This mandate has expired.";
    return undefined;
  };
  const wrong = problem();
  return (
    <>
      <header className="page">
        <h1>
          {mandate.side === "buy"
            ? "Someone wants to buy this from you"
            : "Someone wants to sell you this"}
        </h1>
        <p>
          Seal limits of your own and name an agent. Then the two agents can haggle. Neither of you
          ever learns how far the other would have gone.
        </p>
      </header>
      {wrong ? (
        <Trouble>{wrong}</Trouble>
      ) : (
        <Open invitation={{ mandate, token, brief: brief ?? "" }} startWith="buy" />
      )}
    </>
  );
}
