import { NextResponse } from "next/server";
import { requireProjectAccess } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { deleteFeature, updateFeature } from "@/lib/data/features";
import { dataErrorResponse, jsonError, parseJson, refusedBodyResponse } from "@/lib/http";
import { canManageFeatures } from "@/lib/permissions";
import { uuidSchema } from "@/lib/schemas/common";
import { updateFeatureSchema } from "@/lib/schemas/feature";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string; featureId: string }> };

async function requireFeatureManager(request: Request, context: Context) {
  const { agencySlug, projectSlug, featureId } = await context.params;
  if (!uuidSchema.safeParse(featureId).success) return { error: jsonError(400, "Invalid feature id") };
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access;
  if (!canManageFeatures(access.role)) return { error: jsonError(403, "Forbidden") };
  return { ...access, featureId };
}

export async function PATCH(request: Request, context: Context) {
  const access = await requireFeatureManager(request, context);
  if (access.error) return access.error;

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = updateFeatureSchema.safeParse(body.data);
  if (!parsed.success) return refusedBodyResponse(parsed.error);

  try {
    return NextResponse.json({ feature: await updateFeature(access.project.id, access.featureId, parsed.data) });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}

export async function DELETE(request: Request, context: Context) {
  const access = await requireFeatureManager(request, context);
  if (access.error) return access.error;

  try {
    await deleteFeature(access.project.id, access.featureId);
    return NextResponse.json({ success: true });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
