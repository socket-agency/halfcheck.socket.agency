import { NextResponse } from "next/server";
import { requireSessionsAccess } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { endSession } from "@/lib/data/sessions";
import { dataErrorResponse, jsonError, parseJson, refusedBodyResponse } from "@/lib/http";
import { canEndSession } from "@/lib/permissions";
import { uuidSchema } from "@/lib/schemas/common";
import { endSessionSchema } from "@/lib/schemas/session";
import { sessionEntry } from "@/lib/session-view";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string; sessionId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { agencySlug, projectSlug, sessionId } = await params;
  if (!uuidSchema.safeParse(sessionId).success) return jsonError(400, "Invalid session id");
  const access = await requireSessionsAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = endSessionSchema.safeParse(body.data);
  if (!parsed.success) return refusedBodyResponse(parsed.error);

  try {
    const starterOnly = canEndSession(access.role) ? {} : { startedBy: access.session.userId };
    return NextResponse.json({ session: sessionEntry(await endSession(access.project.id, sessionId, starterOnly)) });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
