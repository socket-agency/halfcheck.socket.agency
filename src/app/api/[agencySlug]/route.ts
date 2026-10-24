import { NextResponse } from "next/server";
import { requireAgencyAccess, requireAgencyOwner } from "@/lib/api-auth";
import { updateAgency } from "@/lib/data/agencies";
import { listProjectsForUser } from "@/lib/data/projects";
import { jsonError, parseJson } from "@/lib/http";
import { updateAgencySchema } from "@/lib/schemas/agency";

type Context = { params: Promise<{ agencySlug: string }> };

/** The workspace as the caller sees it: agency, their agency role, the projects open to them. */
export async function GET(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyAccess(request, agencySlug);
  if (access.error) return access.error;

  const projects = await listProjectsForUser(access.agency.id, access.session.userId);
  return NextResponse.json({ agency: access.agency, agencyRole: access.agencyRole, projects });
}

export async function PATCH(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyOwner(request, agencySlug);
  if (access.error) return access.error;

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = updateAgencySchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0].message);

  const agency = await updateAgency(access.agency.id, parsed.data);
  if (!agency) return jsonError(404, "Agency not found");
  return NextResponse.json({ agency });
}
