import { NextResponse } from "next/server";
import { requireProjectAccess } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { createFeature, listFeatures } from "@/lib/data/features";
import { dataErrorResponse, jsonError, parseJson, refusedBodyResponse } from "@/lib/http";
import { canManageFeatures } from "@/lib/permissions";
import { createFeatureSchema } from "@/lib/schemas/feature";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string }> };

export async function GET(request: Request, { params }: Context) {
  const { agencySlug, projectSlug } = await params;
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;
  return NextResponse.json({ features: await listFeatures(access.project.id) });
}

export async function POST(request: Request, { params }: Context) {
  const { agencySlug, projectSlug } = await params;
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;
  if (!canManageFeatures(access.role)) return jsonError(403, "Forbidden");

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = createFeatureSchema.safeParse(body.data);
  if (!parsed.success) return refusedBodyResponse(parsed.error);

  try {
    const feature = await createFeature(access.project.id, parsed.data);
    return NextResponse.json({ feature }, { status: 201 });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
