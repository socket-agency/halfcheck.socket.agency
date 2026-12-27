import { NextResponse } from "next/server";
import { requireAgencyMember, requireAgencyOwner } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { addAgencyMember, listAgencyMembers } from "@/lib/data/members";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { inviteByEmail } from "@/lib/invitations";
import { addAgencyMemberSchema } from "@/lib/schemas/member";

type Context = { params: Promise<{ agencySlug: string }> };

/** Agency staff see who is on the team; clients do not. */
export async function GET(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyMember(request, agencySlug);
  if (access.error) return access.error;
  return NextResponse.json({ members: await listAgencyMembers(access.agency.id) });
}

/** Owners add an existing account by email; an address without an account gets an emailed invite. */
export async function POST(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyOwner(request, agencySlug);
  if (access.error) return access.error;

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = addAgencyMemberSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0].message);

  try {
    const added = await addAgencyMember(access.agency.id, parsed.data);
    if (added) return NextResponse.json({ ...added, invited: false }, { status: 201 });
    return await inviteByEmail({
      ...parsed.data,
      agency: access.agency,
      project: null,
      invitedBy: access.session.userId,
    });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
