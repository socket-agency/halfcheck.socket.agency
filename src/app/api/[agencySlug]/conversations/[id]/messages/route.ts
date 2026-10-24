import { NextResponse } from "next/server";
import { requireAgencyAccess } from "@/lib/api-auth";
import { getConversation, listMessages } from "@/lib/data/conversations";
import { jsonError } from "@/lib/http";
import { uuidSchema } from "@/lib/schemas/common";

type Context = { params: Promise<{ agencySlug: string; id: string }> };

/** Stored messages of one of the caller's conversations, in the order they were written. */
export async function GET(request: Request, { params }: Context) {
  const { agencySlug, id } = await params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid conversation id");
  const access = await requireAgencyAccess(request, agencySlug);
  if (access.error) return access.error;

  const conversation = await getConversation(access.agency.id, access.session.userId, id);
  if (!conversation) return jsonError(404, "Conversation not found");
  return NextResponse.json({ messages: await listMessages(id) });
}
