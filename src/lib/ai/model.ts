import { anthropic } from "@ai-sdk/anthropic";
import type { LanguageModel } from "ai";

export const CHAT_MODEL = "claude-opus-5-5";
export const TITLE_MODEL = "claude-haiku-5-5";

/** The one place models are chosen, so tests can swap in a mock and BYOK can plug in later. */
export function getModel(kind: "chat" | "title"): LanguageModel {
  return anthropic(kind === "chat" ? CHAT_MODEL : TITLE_MODEL);
}
