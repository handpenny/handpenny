/** What this browser keeps for its owner, and how to take it elsewhere. */
import { useState } from "react";
import { link } from "../lib/router.ts";
import { backup, download, restore, useKept } from "../lib/store.ts";
import { plural, sayError } from "../lib/words.ts";
import { Trouble } from "../ui/bits.tsx";

export function Yours() {
  const { mandates, keys } = useKept();
  const [said, setSaid] = useState<{ error: string } | { done: string }>();
  return (
    <>
      <header className="page">
        <h1>Yours</h1>
        <p>
          Your limits, test keys and descriptions are kept in this browser and nowhere else. If you
          clear it without a backup, they are gone. The mandates on the chain stay, but you could
          not raise your agent’s authority any more.
        </p>
      </header>
      {mandates.length === 0 ? (
        <p>
          Nothing here yet. <a href={link(["open"])}>Open a mandate</a>
        </p>
      ) : (
        <ul className="list">
          {mandates.map(({ id, brief, secret }) => (
            <li key={id}>
              <a href={link(["mandate", String(id)])}>
                Mandate {id}, to {secret.side}
              </a>
              <span>{brief}</span>
            </li>
          ))}
        </ul>
      )}
      <section>
        <h2>Backup</h2>
        <p>
          The file has {plural(Object.keys(keys).length, "test key")} and the limits of{" "}
          {plural(mandates.length, "mandate")}. Anyone who has it can act as you.
        </p>
        <div className="buttons">
          <button
            type="button"
            disabled={mandates.length === 0}
            onClick={() => download("handpenny-backup.json", backup())}
          >
            Download a backup
          </button>
          <label className="button">
            Put a backup back
            <input
              type="file"
              accept="application/json"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                try {
                  restore(await file.text());
                  setSaid({ done: "It is back." });
                } catch (error) {
                  setSaid({ error: sayError(error) });
                }
              }}
            />
          </label>
        </div>
        <div aria-live="polite">
          {said && ("error" in said ? <Trouble>{said.error}</Trouble> : <p>{said.done}</p>)}
        </div>
      </section>
    </>
  );
}
