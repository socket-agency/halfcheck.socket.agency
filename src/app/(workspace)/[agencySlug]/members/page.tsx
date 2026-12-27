import { notFound, redirect } from "next/navigation";
import { MembersPanel, type RoleOption } from "@/components/members-panel";
import { getCurrentUser } from "@/lib/auth";
import { listAgencyMembers } from "@/lib/data/members";
import { pendingInviteRows } from "@/lib/invite-rows";
import { isMailConfigured } from "@/lib/mail";
import { canManageAgency } from "@/lib/permissions";
import { getWorkspace } from "@/lib/workspace";
import { AccessDenied } from "../_components/access-denied";

const AGENCY_ROLES: RoleOption[] = [
  { value: "member", label: "Member", hint: "Opens every project in the agency and works on tasks." },
  { value: "owner", label: "Owner", hint: "Everything a member can do, plus projects, people, keys and settings." },
];

export default async function AgencyMembersPage({ params }: { params: Promise<{ agencySlug: string }> }) {
  const [user, { agencySlug }] = await Promise.all([getCurrentUser(), params]);
  if (!user) redirect("/login");
  const ws = await getWorkspace(user.id, agencySlug);
  if (!ws) notFound();
  if (!canManageAgency(ws.role)) return <AccessDenied agencySlug={ws.agency.slug} what="the agency's members" who="owners" />;

  const [members, invites] = await Promise.all([
    listAgencyMembers(ws.agency.id),
    pendingInviteRows({ agencyId: ws.agency.id, projectId: null }),
  ]);

  return (
    <MembersPanel
      title="Members"
      description={`People on the ${ws.agency.name} team. Clients are added per project.`}
      members={members}
      invites={invites}
      roles={AGENCY_ROLES}
      defaultRole="member"
      apiBase={`/api/${encodeURIComponent(ws.agency.slug)}/members`}
      invitesEnabled={isMailConfigured()}
    />
  );
}
