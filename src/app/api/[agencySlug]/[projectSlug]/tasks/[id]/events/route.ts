import { NextResponse } from "next/server";
import { requireTaskAccess } from "@/lib/api-auth";
import { listTaskEvents } from "@/lib/data/events";
import { isReviewEventVisibleTo } from "@/lib/reviews";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string; id: string }> };

/** The activity log of a live task; deleted tasks are unreachable like everywhere else. */
export async function GET(request: Request, { params }: Context) {
  const { agencySlug, projectSlug, id } = await params;
  const access = await requireTaskAccess(request, agencySlug, projectSlug, id);
  if (access.error) return access.error;
  const events = await listTaskEvents(id);
  return NextResponse.json({ events: events.filter((event) => isReviewEventVisibleTo(access.role, event)) });
}
