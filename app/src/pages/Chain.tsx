/** Everything that has happened on the contract, newest first. */
import { type Bargain, type Mandate, TESTNET, type TokenInfo } from "@handpenny/sdk";
import { handpenny, money, useLoad } from "../lib/chain.ts";
import { link } from "../lib/router.ts";
import { plural, when } from "../lib/words.ts";
import { OnChain } from "../ui/bits.tsx";
import { STATE_WORDS, Waiting } from "./parts.tsx";

const SHOWN = 25;

/** The last few ids, newest first. */
const last = (count: number) => Array.from({ length: Math.min(count, SHOWN) }, (_, i) => count - i);

export function Chain() {
  const { data, error } = useLoad(async () => {
    const counts = await handpenny.counts();
    const [mandates, bargains] = await Promise.all([
      handpenny.mandates(last(counts.mandates)),
      handpenny.bargains(last(counts.bargains)),
    ]);
    const addresses = new Set([
      ...mandates.map((m) => m.table.token),
      ...bargains.map((b) => b.token),
    ]);
    const tokens = new Map<string, TokenInfo>();
    await Promise.all(
      [...addresses].map(async (address) => tokens.set(address, await handpenny.token(address))),
    );
    return { counts, mandates, bargains, tokens };
  }, "chain");

  return (
    <>
      <header className="page">
        <h1>On the chain</h1>
        <p>
          Read straight from the contract <OnChain kind="contract" id={TESTNET.contract} />. Anyone
          can see this much. Nobody can see a limit.
        </p>
      </header>
      {!data ? (
        <Waiting error={error} what="the contract" />
      ) : (
        <>
          <section>
            <h2>{plural(data.counts.bargains, "bargain")}</h2>
            <Bargains bargains={data.bargains} tokens={data.tokens} />
          </section>
          <section>
            <h2>{plural(data.counts.mandates, "mandate")}</h2>
            <Mandates mandates={data.mandates} />
          </section>
        </>
      )}
    </>
  );
}

function Bargains({ bargains, tokens }: { bargains: Bargain[]; tokens: Map<string, TokenInfo> }) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>Bargain</th>
            <th className="number">Price</th>
            <th className="number">Up front</th>
            <th className="number">Days</th>
            <th>Struck</th>
            <th>Now</th>
          </tr>
        </thead>
        <tbody>
          {bargains.map(({ id, price, token, terms, struckAt, state }) => {
            const info = tokens.get(token);
            return (
              <tr key={id}>
                <td>
                  <a href={link(["bargain", String(id)])}>{id}</a>
                </td>
                <td className="number">{info ? money(price, info) : ""}</td>
                <td className="number">{terms.deposit}%</td>
                <td className="number">{terms.days}</td>
                <td>{when(struckAt)}</td>
                <td>{STATE_WORDS[state.kind]}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Mandates({ mandates }: { mandates: Mandate[] }) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>Mandate</th>
            <th>To</th>
            <th>Owner</th>
            <th>Limits</th>
            <th>Now</th>
          </tr>
        </thead>
        <tbody>
          {mandates.map(({ id, side, owner, state, expiresAt }) => (
            <tr key={id}>
              <td>
                <a href={link(["mandate", String(id)])}>{id}</a>
              </td>
              <td>{side}</td>
              <td>
                <OnChain kind="account" id={owner} />
              </td>
              <td>sealed</td>
              <td>
                {state.kind === "open" && expiresAt * 1000 < Date.now()
                  ? "expired"
                  : STATE_WORDS[state.kind]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
