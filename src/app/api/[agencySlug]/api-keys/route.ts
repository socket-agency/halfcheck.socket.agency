import { NextResponse } from "next/server";
import { requireAgencyAccess } from "@/lib/api-auth";
import { resolveAgencyWideRole } from "@/lib/data/access";
import { createApiKey, listApiKeys } from "@/lib/data/api-keys";
import { jsonError, parseJson } from "@/lib/http";
import { canManageApiKeys } from "@/lib/permissions";
import { createApiKeySchema } from "@/lib/schemas/api-key";

type Context = { params: Promise<{ agencySlug: string }> };

/** The caller's own keys for this agency; the hash never leaves the database. */
export async function GET(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyAccess(request, agencySlug);
  if (access.error) return access.error;
  return NextResponse.json({ keys: await listApiKeys(access.agency.id, access.session.userId) });
}

/** Mints a key; the secret is in the response once and nowhere else. Clients need the agency's consent. */
export async function POST(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyAccess(request, agencySlug);
  if (access.error) return access.error;

  const role = await resolveAgencyWideRole(access.session.userId, access.agency.id);
  if (!canManageApiKeys(role, access.agency.allowClientApiKeys)) {
    return jsonError(403, "This agency does not allow client API keys");
  }

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = createApiKeySchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, "Invalid API key data", parsed.error.flatten());

  const { key, raw } = await createApiKey(access.agency.id, access.session.userId, parsed.data);
  return NextResponse.json({ key, secret: raw }, { status: 201 });
}
