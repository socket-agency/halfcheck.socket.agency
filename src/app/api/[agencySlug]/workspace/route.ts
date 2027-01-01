import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { jsonError } from "@/lib/http";
import { getWorkspace, workspaceValue } from "@/lib/workspace";

type Context = { params: Promise<{ agencySlug: string }> };

export async function GET(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;
  const ws = await getWorkspace(auth.session.userId, agencySlug);
  return ws ? NextResponse.json(workspaceValue(ws)) : jsonError(404, "Agency not found");
}
