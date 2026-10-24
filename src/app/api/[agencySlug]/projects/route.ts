import { NextResponse } from "next/server";
import { requireAgencyAccess } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { createProject, listProjectsForUser } from "@/lib/data/projects";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { canCreateProject } from "@/lib/permissions";
import { createProjectSchema } from "@/lib/schemas/project";

type Context = { params: Promise<{ agencySlug: string }> };

export async function GET(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyAccess(request, agencySlug);
  if (access.error) return access.error;
  return NextResponse.json({ projects: await listProjectsForUser(access.agency.id, access.session.userId) });
}

/** Agency owners only; the creator becomes the project's manager. */
export async function POST(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyAccess(request, agencySlug);
  if (access.error) return access.error;
  if (!canCreateProject(access.agencyRole)) return jsonError(403, "Forbidden");

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = createProjectSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0].message);

  try {
    const project = await createProject(access.agency.id, parsed.data, access.session.userId);
    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
