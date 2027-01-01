import { requireAgencyAccess } from "@/lib/api-auth";
import { changeFeed, type Change } from "@/lib/change-feed";
import { changeStream } from "@/lib/change-stream";
import { resolveMembershipInAgency } from "@/lib/data/access";
import { jsonError } from "@/lib/http";
import { isAgencyStaff } from "@/lib/permissions";

export const maxDuration = 300;

type Context = { params: Promise<{ agencySlug: string }> };

export async function GET(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyAccess(request, agencySlug);
  if (access.error) return access.error;
  const { agency, session } = access;

  const early: Change[] = [];
  let stream: ReturnType<typeof changeStream> | undefined;
  let lost = false;
  let unsubscribe: () => void;
  try {
    unsubscribe = await changeFeed.subscribe(
      agency.id,
      (change) => (stream ? stream.receive(change) : early.push(change)),
      (reason) => {
        console.warn("The change feed was lost", reason);
        lost = true;
        stream?.end();
      },
    );
  } catch (err) {
    console.error("Could not subscribe to changes", err);
    return jsonError(503, "Live updates are not available");
  }

  try {
    const { agencyRole, projectRoles } = await resolveMembershipInAgency(session.userId, agency.id);
    stream = changeStream(
      {
        userId: session.userId,
        seesProject: (projectId) => isAgencyStaff(agencyRole) || Object.hasOwn(projectRoles, projectId),
      },
      { signal: request.signal, onClose: unsubscribe },
    );
    early.forEach(stream.receive);
    if (lost) stream.end();
    return new Response(stream.body, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    unsubscribe();
    throw err;
  }
}
