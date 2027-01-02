import { NextResponse } from "next/server";
import { requireSessionsAccess } from "@/lib/api-auth";
import { listSessionsWithCounts } from "@/lib/data/sessions";
import { canEndSession } from "@/lib/permissions";
import { sessionEntry, type SessionListItem } from "@/lib/session-view";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string }> };

export async function GET(request: Request, { params }: Context) {
  const { agencySlug, projectSlug } = await params;
  const access = await requireSessionsAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;
  const sessions: SessionListItem[] = (await listSessionsWithCounts(access.project.id)).map((session) => ({
    ...sessionEntry(session),
    mayEnd: session.endedAt === null && (canEndSession(access.role) || session.startedBy === access.session.userId),
    startedBy: { id: session.startedBy, name: session.starterName },
    taskCount: session.taskCount,
    waitingCount: session.waitingCount,
  }));
  return NextResponse.json({ sessions });
}
