import { NextResponse } from "next/server";
import { requireProjectAccess } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { addProjectMember, listProjectMembers, listProjectPeople } from "@/lib/data/members";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { inviteByEmail } from "@/lib/invitations";
import { canManageProjectMembers } from "@/lib/permissions";
import { addProjectMemberSchema } from "@/lib/schemas/member";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string }> };

/** The assignee picker (`agencyTeam` / `clients`) plus the project's memberships. */
export async function GET(request: Request, { params }: Context) {
  const { agencySlug, projectSlug } = await params;
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;

  const [people, members] = await Promise.all([
    listProjectPeople(access.project.id),
    listProjectMembers(access.project.id),
  ]);
  return NextResponse.json({ ...people, members });
}

/** Owners and project managers add an existing account by email; an address without an account gets an emailed invite. */
export async function POST(request: Request, { params }: Context) {
  const { agencySlug, projectSlug } = await params;
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;
  if (!canManageProjectMembers(access.role)) return jsonError(403, "Forbidden");

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = addProjectMemberSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0].message);

  try {
    const added = await addProjectMember(access.project.id, parsed.data);
    if (added) return NextResponse.json({ ...added, invited: false }, { status: 201 });
    return await inviteByEmail({
      ...parsed.data,
      agency: access.agency,
      project: access.project,
      invitedBy: access.session.userId,
    });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
