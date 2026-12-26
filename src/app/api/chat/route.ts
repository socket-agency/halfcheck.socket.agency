import { convertToModelMessages, stepCountIs, streamText, type UIMessage } from "ai";
import { resolveChatContext } from "@/lib/ai/context";
import { generateConversationTitle } from "@/lib/ai/generate-title";
import { getModel } from "@/lib/ai/model";
import { getSystemPrompt } from "@/lib/ai/system-prompt";
import { getTools } from "@/lib/ai/tools";
import { requireAuth } from "@/lib/api-auth";
import { appendMessage, deleteMessagesAfter, ensureConversation, listMessages } from "@/lib/data/conversations";
import { isDataError } from "@/lib/data/errors";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { chatLimiter } from "@/lib/rate-limit";
import { chatRequestSchema } from "@/lib/schemas/chat";

// Pro plan supports up to 60s
export const maxDuration = 60;

/**
 * One user message in, a streamed assistant reply out. The browser sends only its
 * latest message; the conversation history lives here, so a client can neither
 * forge assistant turns nor grow the request without bound.
 */
export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const userId = auth.session.userId;

  const { success } = await chatLimiter.limit(userId);
  if (!success) return jsonError(429, "Too many requests");

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = chatRequestSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, "Invalid chat request", parsed.error.flatten());
  const { id, agencySlug, projectSlug, message } = parsed.data;

  const ctx = await resolveChatContext(userId, agencySlug, projectSlug);
  if (!ctx) return jsonError(404, "Not found");

  let conversation;
  try {
    conversation = await ensureConversation(id, ctx.agency.id, userId);
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
  const needsTitle = conversation.title === null;

  // A message id we already hold is a retry of that turn: whatever followed it (a failed or
  // partial reply) is discarded so the stored transcript matches what the person sees.
  const stored = (await listMessages(id)) as unknown as UIMessage[];
  const replayAt = stored.findIndex((m) => m.id === message.id);
  const history = replayAt === -1 ? stored : stored.slice(0, replayAt);
  if (replayAt === -1) await appendMessage(id, { id: message.id, role: "user", parts: message.parts });
  else await deleteMessagesAfter(id, message.id);
  const messages: UIMessage[] = [...history, message as UIMessage];

  const result = streamText({
    model: getModel("chat"),
    system: getSystemPrompt(ctx),
    messages: await convertToModelMessages(messages, { ignoreIncompleteToolCalls: true }),
    tools: getTools(ctx),
    stopWhen: stepCountIs(5),
    maxOutputTokens: 4096,
  });

  return result.toUIMessageStreamResponse({
    originalMessages: messages,
    generateMessageId: () => crypto.randomUUID(),
    onFinish: async ({ responseMessage, isAborted }) => {
      if (isAborted) return;
      try {
        await appendMessage(id, { id: responseMessage.id, role: responseMessage.role, parts: responseMessage.parts });
        if (needsTitle) {
          const firstText = message.parts.map((p) => p.text).join("\n");
          await generateConversationTitle(id, firstText);
        }
      } catch (error) {
        console.error("Failed to persist chat message:", error);
      }
    },
  });
}
