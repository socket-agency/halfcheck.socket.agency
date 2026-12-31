import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { requireAgencyMember } from "@/lib/api-auth";
import { listTasks } from "@/lib/data/tasks";
import { parseTaskFilters } from "@/lib/task-filters";

type Context = { params: Promise<{ agencySlug: string }> };

/** Every live task in the agency for staff, plus the projects needed to label them. */
export async function GET(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyMember(request, agencySlug);
  if (access.error) return access.error;

  const filters = parseTaskFilters(new URL(request.url).searchParams);
  const [tasks, projectRows] = await Promise.all([
    listTasks({ agencyId: access.agency.id }, filters, { personFirst: true }),
    db
      .select({ id: projects.id, name: projects.name, slug: projects.slug, status: projects.status })
      .from(projects)
      .where(eq(projects.agencyId, access.agency.id))
      .orderBy(asc(projects.name)),
  ]);
  return NextResponse.json({ tasks, projects: projectRows });
}
