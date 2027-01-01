import { NextResponse } from "next/server";
import { requireProjectAccess } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { createRepository, listRepositories } from "@/lib/data/repositories";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { canManageRepositories } from "@/lib/permissions";
import { createRepositorySchema } from "@/lib/schemas/repository";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string }> };

export async function GET(request: Request, { params }: Context) {
  const { agencySlug, projectSlug } = await params;
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;
  return NextResponse.json({ repositories: await listRepositories(access.project.id) });
}

export async function POST(request: Request, { params }: Context) {
  const { agencySlug, projectSlug } = await params;
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;
  if (!canManageRepositories(access.role)) return jsonError(403, "Forbidden");

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = createRepositorySchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, "Invalid repository data", parsed.error.flatten());

  try {
    const repository = await createRepository(access.project.id, parsed.data);
    return NextResponse.json({ repository }, { status: 201 });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
