import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getBoardSummary } from "@/lib/data/summary";
import { canViewDashboard, isAgencyStaff } from "@/lib/permissions";
import { getWorkspace } from "@/lib/workspace";
import { Dashboard } from "./_components/dashboard/dashboard";

/** The agency's front page: staff get the dashboard; clients go straight to their first board. */
export default async function AgencyPage({ params }: { params: Promise<{ agencySlug: string }> }) {
  const [user, { agencySlug }] = await Promise.all([getCurrentUser(), params]);
  if (!user) redirect("/login");
  const ws = await getWorkspace(user.id, agencySlug);
  if (!ws) notFound();

  if (!canViewDashboard(ws.role)) {
    const first = ws.projects.find((project) => project.status === "active") ?? ws.projects[0];
    if (first) redirect(`/${ws.agency.slug}/${first.slug}`);
  }

  // Agency staff see every project; a project-only manager sees just the projects they belong to.
  const summary = await getBoardSummary(
    isAgencyStaff(ws.role) ? { agencyId: ws.agency.id } : { projectIds: ws.projects.map((project) => project.id) },
  );
  return <Dashboard summary={summary} />;
}
