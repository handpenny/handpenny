/** A speaker that uses Claude. Runs in Node, and in a browser with the visitor's own key. */
import Anthropic, { type ClientOptions } from "@anthropic-ai/sdk";
import { betaJSONSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import { LINE_SCHEMA, readLine, systemPrompt, turnPrompt } from "./prompt.ts";
import type { Speaker } from "./speaker.ts";

export const CLAUDE_MODEL = "claude-opus-5-6";

export interface ClaudeOptions extends ClientOptions {
  model?: string;
}

/**
 * With no options the SDK finds credentials the usual way: `ANTHROPIC_API_KEY`,
 * or a profile from `ant auth login`. In a browser, pass the visitor's own
 * `apiKey` and `dangerouslyAllowBrowser: true`, and keep the key in memory only.
 */
export function claude({ model = CLAUDE_MODEL, ...client }: ClaudeOptions = {}): Speaker {
  const anthropic = new Anthropic({ timeout: 60_000, ...client });
  return {
    name: "Claude",
    async speak(situation) {
      const reply = await anthropic.beta.messages.parse({
        model,
        max_tokens: 4000,
        system: systemPrompt(situation.side),
        messages: [{ role: "user", content: turnPrompt(situation) }],
        // Choosing from four offers and writing two sentences needs little thought.
        output_config: { effort: "low", format: betaJSONSchemaOutputFormat(LINE_SCHEMA) },
        // If a safety check declines by mistake, another model answers instead.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
      // Anything else means the answer is missing or cut short.
      if (reply.stop_reason !== "end_turn")
        throw new Error(`it stopped early: ${reply.stop_reason}`);
      return readLine(reply.parsed_output);
    },
  };
}
