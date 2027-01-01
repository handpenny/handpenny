/**
 * A speaker for any server with an OpenAI-style chat endpoint: Ollama, vLLM,
 * LM Studio and others. This is how to run an agent on your own machine with an
 * open model and no account anywhere.
 */
import { LINE_SCHEMA, readLine, systemPrompt, turnPrompt } from "./prompt.ts";
import type { Speaker } from "./speaker.ts";

export interface ChatOptions {
  /** For example "http://localhost:11434/v1" for Ollama. */
  baseUrl: string;
  model: string;
  apiKey?: string | undefined;
  /** Milliseconds to wait for one answer. */
  timeout?: number;
  fetch?: typeof fetch;
}

interface ChatReply {
  choices?: { message?: { content?: string | null } }[];
}

/** Ask the model one question and get back JSON that fits `schema`. */
export async function askForJson(
  { baseUrl, model, apiKey, timeout = 60_000, fetch: ask = fetch }: ChatOptions,
  messages: { role: "system" | "user" | "assistant"; content: string }[],
  schema: { name: string; schema: object },
): Promise<unknown> {
  const response = await ask(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({
      model,
      messages,
      response_format: { type: "json_schema", json_schema: { ...schema, strict: true } },
    }),
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`the model server answered ${response.status}`);
  const reply = (await response.json()) as ChatReply;
  const content = reply.choices?.[0]?.message?.content;
  if (!content) throw new Error("the model said nothing");
  return JSON.parse(content) as unknown;
}

export function chat(options: ChatOptions): Speaker {
  return {
    name: options.model,
    async speak(situation) {
      const answer = await askForJson(
        options,
        [
          { role: "system", content: systemPrompt(situation.side) },
          { role: "user", content: turnPrompt(situation) },
        ],
        { name: "line", schema: LINE_SCHEMA },
      );
      return readLine(answer);
    },
  };
}
