import { NextResponse } from "next/server";
import { requireAgencyAccess } from "@/lib/api-auth";
import { listConversations } from "@/lib/data/conversations";

type Context = { params: Promise<{ agencySlug: string }> };

/** The caller's chats in this agency, most recently active first. */
export async function GET(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyAccess(request, agencySlug);
  if (access.error) return access.error;
  return NextResponse.json({ conversations: await listConversations(access.agency.id, access.session.userId) });
}
