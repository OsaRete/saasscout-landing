import { Tiktoken } from "js-tiktoken/lite";
import ranks from "js-tiktoken/ranks/o200k_base";

export const OPENROUTER_INPUT_TOKEN_LIMIT = 12_000;
// Two text messages and provider chat framing share this margin, apart from the counted schema.
const CHAT_FRAMING_RESERVE = 1_024;
let tokenizer: Tiktoken | undefined;

export function countOpenRouterInputTokens(messages: unknown, format?: { type: string }): number {
  if (!Array.isArray(messages) || !messages.length || messages.length > 2) return Infinity;
  let count = CHAT_FRAMING_RESERVE;
  for (const message of messages) {
    if (!message || Object.keys(message).length !== 2 ||
        (message.role !== "system" && message.role !== "user") || typeof message.content !== "string") return Infinity;
    tokenizer ??= new Tiktoken(ranks);
    count += tokenizer.encode(message.content, [], []).length;
  }
  if (format?.type === "json_schema") {
    tokenizer ??= new Tiktoken(ranks);
    count += tokenizer.encode(JSON.stringify(format), [], []).length;
  }
  return count;
}
