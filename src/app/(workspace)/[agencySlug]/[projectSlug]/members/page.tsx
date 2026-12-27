import { notFound, redirect } from "next/navigation";
import { MembersPanel, type RoleOption } from "@/components/members-panel";
import { getCurrentUser } from "@/lib/auth";
import { redirectFromFormerSlug } from "@/lib/former-slug-redirect";
import { pendingInviteRows } from "@/lib/invite-rows";
import { isMailConfigured } from "@/lib/mail";
import { canManageProjectMembers } from "@/lib/permissions";
import { getProject, getWorkspace } from "@/lib/workspace";
import { AccessDenied } from "../../_components/access-denied";

const PROJECT_ROLES: RoleOption[] = [
  { value: "client", label: "Client", hint: "Sees this board, adds backlog ideas and comments, and can ask the assistant." },
  { value: "contributor", label: "Contributor", hint: "Works on tasks and moves them across the board." },
  { value: "manager", label: "Manager", hint: "Runs the project: tasks, people and settings." },
];

export default async function ProjectMembersPage({
  params,
}: {
  params: Promise<{ agencySlug: string; projectSlug: string }>;
}) {
  const [user, { agencySlug, projectSlug }] = await Promise.all([getCurrentUser(), params]);
  if (!user) redirect("/login");
  const ws = await getWorkspace(user.id, agencySlug);
  if (!ws) notFound();
  const ctx = await getProject(ws, projectSlug);
  if (!ctx) notFound();
  redirectFromFormerSlug({ agencySlug, projectSlug }, ctx.project.slug, ["members"]);
  if (!canManageProjectMembers(ctx.role)) {
    return <AccessDenied agencySlug={ws.agency.slug} what="this project's members" who="the project manager or an agency owner" />;
  }

  const invites = await pendingInviteRows({ agencyId: ws.agency.id, projectId: ctx.project.id });

  return (
    <MembersPanel
      title={`${ctx.project.name} members`}
      description="Who can open this board. Clients only ever see the projects they are added to."
      members={ctx.members}
      invites={invites}
      roles={PROJECT_ROLES}
      defaultRole="client"
      apiBase={`/api/${encodeURIComponent(ws.agency.slug)}/${encodeURIComponent(ctx.project.slug)}/members`}
      invitesEnabled={isMailConfigured()}
      footnote="Agency owners and members can open every project without being listed here."
    />
  );
}
