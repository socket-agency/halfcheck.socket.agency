import { NextResponse } from "next/server";
import { requireAgencyMember, requireAgencyOwner } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { addAgencyMember, listAgencyMembers } from "@/lib/data/members";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { addAgencyMemberSchema } from "@/lib/schemas/member";

type Context = { params: Promise<{ agencySlug: string }> };

/** Agency staff see who is on the team; clients do not. */
export async function GET(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyMember(request, agencySlug);
  if (access.error) return access.error;
  return NextResponse.json({ members: await listAgencyMembers(access.agency.id) });
}

/** Owners add people by email, creating the account when the address is new. */
export async function POST(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyOwner(request, agencySlug);
  if (access.error) return access.error;

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = addAgencyMemberSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0].message);

  try {
    const result = await addAgencyMember(access.agency.id, parsed.data);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
