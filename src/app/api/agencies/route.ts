import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { createAgencyWithOwner, listAccessibleAgencies } from "@/lib/data/agencies";
import { isDataError } from "@/lib/data/errors";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { createAgencySchema } from "@/lib/schemas/agency";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  return NextResponse.json({ agencies: await listAccessibleAgencies(auth.session.userId) });
}

/** Any signed-in user can start an agency; they become its first owner. */
export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = createAgencySchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0].message);

  try {
    const agency = await createAgencyWithOwner(parsed.data, auth.session.userId);
    return NextResponse.json({ agency }, { status: 201 });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
