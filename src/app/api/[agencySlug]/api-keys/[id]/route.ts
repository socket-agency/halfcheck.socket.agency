import { NextResponse } from "next/server";
import { requireAgencyAccess } from "@/lib/api-auth";
import { revokeApiKey } from "@/lib/data/api-keys";
import { jsonError } from "@/lib/http";
import { uuidSchema } from "@/lib/schemas/common";

type Context = { params: Promise<{ agencySlug: string; id: string }> };

/** Revoking is always allowed for one's own key, even after the agency stopped issuing client keys. */
export async function DELETE(request: Request, { params }: Context) {
  const { agencySlug, id } = await params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid API key id");
  const access = await requireAgencyAccess(request, agencySlug);
  if (access.error) return access.error;

  const revoked = await revokeApiKey(access.agency.id, access.session.userId, id);
  if (!revoked) return jsonError(404, "API key not found");
  return NextResponse.json({ success: true });
}
