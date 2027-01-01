import { generateText } from "ai";
import { setConversationTitle } from "@/lib/data/conversations";
import { getModel } from "./model";

/** Names a new conversation after its first question. */
export async function generateConversationTitle(conversationId: string, userMessage: string): Promise<void> {
  const { text } = await generateText({
    model: getModel("title"),
    system: "Generate a short (3-6 word) title summarizing what the user is asking about. Return ONLY the title, no quotes or punctuation.",
    prompt: userMessage,
    maxOutputTokens: 40,
  });
  const title = Array.from(text.trim()).slice(0, 120).join("");
  if (title) await setConversationTitle(conversationId, title);
}
