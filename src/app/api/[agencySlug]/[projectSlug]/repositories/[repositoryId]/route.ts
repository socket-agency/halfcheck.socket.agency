import { NextResponse } from "next/server";
import { requireProjectAccess } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { deleteRepository, updateRepository } from "@/lib/data/repositories";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { canManageRepositories } from "@/lib/permissions";
import { uuidSchema } from "@/lib/schemas/common";
import { updateRepositorySchema } from "@/lib/schemas/repository";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string; repositoryId: string }> };

async function requireRepositoryManager(request: Request, context: Context) {
  const { agencySlug, projectSlug, repositoryId } = await context.params;
  if (!uuidSchema.safeParse(repositoryId).success) return { error: jsonError(400, "Invalid repository id") };
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access;
  if (!canManageRepositories(access.role)) return { error: jsonError(403, "Forbidden") };
  return { ...access, repositoryId };
}

export async function PATCH(request: Request, context: Context) {
  const access = await requireRepositoryManager(request, context);
  if (access.error) return access.error;

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = updateRepositorySchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, "Invalid repository data", parsed.error.flatten());

  try {
    return NextResponse.json({ repository: await updateRepository(access.project.id, access.repositoryId, parsed.data) });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}

export async function DELETE(request: Request, context: Context) {
  const access = await requireRepositoryManager(request, context);
  if (access.error) return access.error;

  try {
    await deleteRepository(access.project.id, access.repositoryId);
    return NextResponse.json({ success: true });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
