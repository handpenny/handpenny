/** Who puts the agent's offers into words. */
import type { SpeakerChoice } from "../demo/state.ts";

const KINDS = [
  ["template", "Plain sentences", "No model and no key."],
  ["claude", "Claude", "With your own API key."],
  ["server", "Another model", "Any server with an OpenAI-style API."],
] as const;

const START: Record<SpeakerChoice["kind"], SpeakerChoice> = {
  template: { kind: "template" },
  claude: { kind: "claude", key: "" },
  server: { kind: "server", url: "http://localhost:11434/v1", model: "qwen2.5:7b", key: "" },
};

/** True once there is enough to start with. */
export const ready = (choice: SpeakerChoice) =>
  choice.kind === "template" ||
  (choice.kind === "claude" ? choice.key !== "" : choice.url !== "" && choice.model !== "");

export function SpeakerPicker({
  choice,
  onChoice,
}: {
  choice: SpeakerChoice;
  onChoice: (choice: SpeakerChoice) => void;
}) {
  return (
    <details className="speaker">
      <summary>
        Who does the talking? <b>{KINDS.find(([kind]) => kind === choice.kind)?.[1]}</b>
      </summary>
      <fieldset>
        <legend>
          Your agent’s offers are worked out without a model. A model can choose between equally
          good ones and put them into words.
        </legend>
        {KINDS.map(([kind, name, note]) => (
          <label key={kind} className="pick">
            <input
              type="radio"
              name="speaker"
              checked={choice.kind === kind}
              onChange={() => onChoice(START[kind])}
            />
            <span>
              {name}
              <small>{note}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {choice.kind === "claude" && (
        <label className="field">
          Anthropic API key
          <input
            type="password"
            autoComplete="off"
            value={choice.key}
            onChange={(event) => onChoice({ ...choice, key: event.target.value.trim() })}
          />
          <small>
            It stays in this tab’s memory, goes only to Anthropic, and is gone when you reload. It
            uses claude-opus-5-6, about ten short messages.
          </small>
        </label>
      )}
      {choice.kind === "server" && (
        <>
          <label className="field">
            Server
            <input
              type="url"
              value={choice.url}
              onChange={(event) => onChoice({ ...choice, url: event.target.value.trim() })}
            />
            <small>It has to allow requests from this site. For Ollama, set OLLAMA_ORIGINS.</small>
          </label>
          <label className="field">
            Model
            <input
              value={choice.model}
              onChange={(event) => onChoice({ ...choice, model: event.target.value.trim() })}
            />
          </label>
          <label className="field">
            Key, if it needs one
            <input
              type="password"
              autoComplete="off"
              value={choice.key}
              onChange={(event) => onChoice({ ...choice, key: event.target.value.trim() })}
            />
          </label>
        </>
      )}
    </details>
  );
}
