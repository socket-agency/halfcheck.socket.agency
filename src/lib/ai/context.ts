import type { AgencyRole } from "@/db/schema";
import { resolveAgencyAccess, resolveAgencyWideRole } from "@/lib/data/access";
import { listProjectsForUser, type ProjectWithRole } from "@/lib/data/projects";
import type { SafeAgency } from "@/lib/data/shared";
import type { EffectiveRole } from "@/lib/permissions";
import { findBySlug } from "@/lib/slugs";

/** Everything a chat request knows about who is asking and what they may touch. */
export interface ChatContext {
  userId: string;
  agency: SafeAgency;
  agencyRole: AgencyRole | null;
  /** Capability ceiling for this chat: the project role, or the agency-wide role. Tools re-check per project. */
  role: EffectiveRole;
  /** The project the chat is opened in, if any. */
  project: ProjectWithRole | null;
  /** Every project of the agency the user can see, with their role on each. */
  projects: ProjectWithRole[];
}

export async function resolveChatContext(
  userId: string,
  agencySlug: string,
  projectSlug?: string,
): Promise<ChatContext | null> {
  const access = await resolveAgencyAccess(userId, agencySlug);
  if (!access) return null;
  const projects = await listProjectsForUser(access.agency.id, userId);

  if (projectSlug !== undefined) {
    const project = findBySlug(projects, projectSlug);
    if (!project) return null;
    return { userId, agency: access.agency, agencyRole: access.agencyRole, role: project.role, project, projects };
  }

  const role = await resolveAgencyWideRole(userId, access.agency.id);
  if (role === null) return null;
  return { userId, agency: access.agency, agencyRole: access.agencyRole, role, project: null, projects };
}
