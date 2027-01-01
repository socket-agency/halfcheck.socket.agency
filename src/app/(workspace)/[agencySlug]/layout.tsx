import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { UserProvider } from "@/components/user-provider";
import { getCurrentUser } from "@/lib/auth";
import { setLastActiveAgency } from "@/lib/data/agencies";
import { requestOwnProjectSlug } from "@/lib/own-project-request";
import { isSidebarHidden, SIDEBAR_COOKIE } from "@/lib/sidebar-preference";
import { getWorkspace } from "@/lib/workspace";
import { WorkspaceProvider, type WorkspaceValue } from "./_components/workspace-provider";
import { WorkspaceShell } from "./_components/workspace-shell";

export default async function AgencyLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ agencySlug: string }>;
}) {
  const [user, { agencySlug }, cookieStore, ownProjectSlug] = await Promise.all([
    getCurrentUser(),
    params,
    cookies(),
    requestOwnProjectSlug(),
  ]);
  if (!user) redirect("/login");
  const ws = await getWorkspace(user.id, agencySlug);
  if (!ws) notFound();

  if (user.lastActiveAgencyId !== ws.agency.id) {
    after(() => setLastActiveAgency(user.id, ws.agency.id));
  }

  const value: WorkspaceValue = {
    agency: {
      id: ws.agency.id,
      name: ws.agency.name,
      slug: ws.agency.slug,
      allowClientApiKeys: ws.agency.allowClientApiKeys,
    },
    agencyRole: ws.agencyRole,
    role: ws.role,
    projects: ws.projects.map(({ id, name, slug, status, role, repositories }) => ({
      id,
      name,
      slug,
      status,
      role,
      repositories: repositories.map((repository) => ({ id: repository.id, name: repository.name })),
    })),
    ownProjectSlug,
    agencies: ws.agencies.map(({ id, name, slug, agencyRole }) => ({ id, name, slug, agencyRole })),
  };

  return (
    <UserProvider user={user}>
      <WorkspaceProvider value={value}>
        <WorkspaceShell initialSidebarHidden={isSidebarHidden(cookieStore.get(SIDEBAR_COOKIE)?.value)}>
          {children}
        </WorkspaceShell>
      </WorkspaceProvider>
    </UserProvider>
  );
}
