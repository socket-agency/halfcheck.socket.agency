import { NextResponse } from "next/server";
import { requireTaskAccess } from "@/lib/api-auth";
import { addComment, listComments } from "@/lib/data/comments";
import { jsonError, parseJson } from "@/lib/http";
import { commentAsSeenBy } from "@/lib/reviews";
import { createCommentSchema } from "@/lib/schemas/comment";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string; id: string }> };

export async function GET(request: Request, { params }: Context) {
  const { agencySlug, projectSlug, id } = await params;
  const access = await requireTaskAccess(request, agencySlug, projectSlug, id);
  if (access.error) return access.error;
  return NextResponse.json({ comments: (await listComments(id)).map((comment) => commentAsSeenBy(access.role, comment)) });
}

/** Everyone who can see the task can comment on it, clients included. */
export async function POST(request: Request, { params }: Context) {
  const { agencySlug, projectSlug, id } = await params;
  const access = await requireTaskAccess(request, agencySlug, projectSlug, id);
  if (access.error) return access.error;

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = createCommentSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, "Comment body is required", parsed.error.flatten());

  const comment = await addComment(id, access.session.userId, parsed.data.body, "person");
  return NextResponse.json({ comment: commentAsSeenBy(access.role, comment) }, { status: 201 });
}
