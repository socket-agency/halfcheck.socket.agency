import { NextResponse } from "next/server";
import { requireProjectAccess } from "@/lib/api-auth";
import { deleteProject, updateProject } from "@/lib/data/projects";
import { isDataError } from "@/lib/data/errors";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { canDeleteProject, canEditProject } from "@/lib/permissions";
import { updateProjectSchema } from "@/lib/schemas/project";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string }> };

export async function GET(request: Request, { params }: Context) {
  const { agencySlug, projectSlug } = await params;
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;
  return NextResponse.json({ project: access.project, role: access.role, projectRole: access.projectRole });
}

/** Owners and managers rename, describe or archive the project. */
export async function PATCH(request: Request, { params }: Context) {
  const { agencySlug, projectSlug } = await params;
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;
  if (!canEditProject(access.role)) return jsonError(403, "Forbidden");

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = updateProjectSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0].message);

  try {
    const project = await updateProject(access.project.id, parsed.data);
    if (!project) return jsonError(404, "Project not found");
    return NextResponse.json({ project });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}

/** Agency owners only: removes the project, its tasks and their files for good. */
export async function DELETE(request: Request, { params }: Context) {
  const { agencySlug, projectSlug } = await params;
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;
  if (!canDeleteProject(access.role)) return jsonError(403, "Forbidden");

  if (!(await deleteProject(access.project.id))) return jsonError(404, "Project not found");
  return NextResponse.json({ success: true });
}
