import type { FeatureEntry } from "@/lib/feature-view";
import type { RepositoryEntry } from "@/lib/repository-view";
import type { SessionEntry } from "@/lib/session-view";
import type { AgencyRole, EffectiveRole, ProjectStatus } from "@/lib/types";

interface WorkspaceAgency {
  id: string;
  name: string;
  slug: string;
  allowClientApiKeys: boolean;
}

export interface WorkspaceProject {
  id: string;
  name: string;
  slug: string;
  status: ProjectStatus;
  role: EffectiveRole;
  repositories: RepositoryEntry[];
  features: FeatureEntry[];
  sessions: SessionEntry[];
}

interface SwitchableAgency {
  id: string;
  name: string;
  slug: string;
  agencyRole: AgencyRole | null;
}

/** The client-safe slice of the workspace; everything the sidebar and dialogs need. */
export interface WorkspaceValue {
  agency: WorkspaceAgency;
  agencyRole: AgencyRole | null;
  role: EffectiveRole;
  projects: WorkspaceProject[];
  agencies: SwitchableAgency[];
}
