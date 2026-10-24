import { resolveChatContext, type ChatContext } from "@/lib/ai/context";
import { getAgencyById } from "@/lib/data/agencies";
import { findApiKey } from "@/lib/data/api-keys";
import { canManageApiKeys } from "@/lib/permissions";

/** An MCP session acts exactly like a chat: same context, same reach. */
export type McpContext = ChatContext;

export interface McpAuthFailure {
  status: 401 | 403;
  message: string;
}

/**
 * Turns a presented API key into the caller's agency context. Roles come from the
 * memberships at request time, never from the key, so a removed member's key stops
 * working the moment they are removed.
 */
export async function buildMcpContext(raw: string): Promise<{ ctx: McpContext } | { error: McpAuthFailure }> {
  const key = await findApiKey(raw);
  if (!key) return { error: { status: 401, message: "Unauthorized: invalid API key" } };

  const agency = await getAgencyById(key.agencyId);
  const ctx = agency ? await resolveChatContext(key.userId, agency.slug) : null;
  if (!agency || !ctx) return { error: { status: 401, message: "Unauthorized: no longer a member of this agency" } };

  if (!canManageApiKeys(ctx.role, agency.allowClientApiKeys)) {
    return { error: { status: 403, message: "Forbidden: client API keys are disabled for this agency" } };
  }
  return { ctx };
}
