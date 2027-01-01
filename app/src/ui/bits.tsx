/** Small parts used on every page. */
import { type ReactNode, useEffect, useState } from "react";
import { EXPLORER } from "../lib/links.ts";
import { short } from "../lib/words.ts";

/** A link to a transaction, contract or account on the block explorer. */
export function OnChain({
  kind,
  id,
  children,
}: {
  kind: "tx" | "contract" | "account";
  id: string;
  children?: ReactNode;
}) {
  return (
    <a href={`${EXPLORER}/${kind}/${id}`} target="_blank" rel="noreferrer" title={id}>
      {children ?? <code>{short(id)}</code>}
    </a>
  );
}

export function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [state, setState] = useState<"ready" | "done" | "failed">("ready");
  useEffect(() => {
    if (state === "ready") return;
    const timer = setTimeout(() => setState("ready"), 2000);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <button
      type="button"
      className="small"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => setState("done"),
          () => setState("failed"),
        )
      }
    >
      <span aria-live="polite">
        {state === "ready" ? label : state === "done" ? "Copied" : "Select the text to copy it"}
      </span>
    </button>
  );
}

/** Text to take somewhere else: a command, a link or a code. */
export function Snippet({ text, label }: { text: string; label?: string }) {
  return (
    <div className="snippet">
      <pre>
        <code>{text}</code>
      </pre>
      <Copy text={text} {...(label ? { label } : {})} />
    </div>
  );
}

/** Something went wrong, in one sentence. */
export function Trouble({ children }: { children: ReactNode }) {
  return (
    <p className="trouble" role="alert">
      {children}
    </p>
  );
}

/** Three dots for "working on it". The words next to it say on what. */
export const Busy = () => <span className="busy" aria-hidden="true" />;
