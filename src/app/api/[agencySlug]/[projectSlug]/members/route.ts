import { NextResponse } from "next/server";
import { requireProjectAccess } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { addProjectMember, listProjectMembers, listProjectPeople } from "@/lib/data/members";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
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

/** Owners and project managers add people by email, creating client accounts as needed. */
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
    const result = await addProjectMember(access.project.id, parsed.data);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
