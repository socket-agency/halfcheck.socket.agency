"use client";

import { createContext, useContext } from "react";
import type { RepositoryEntry } from "@/lib/repository-view";
import type { AgencyRole, EffectiveRole, ProjectStatus } from "@/lib/types";

export interface WorkspaceAgency {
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
}

export interface SwitchableAgency {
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
  ownProjectSlug: string | null;
  agencies: SwitchableAgency[];
}

const WorkspaceContext = createContext<WorkspaceValue | null>(null);

export function WorkspaceProvider({ value, children }: { value: WorkspaceValue; children: React.ReactNode }) {
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceValue {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace must be used inside <WorkspaceProvider>");
  return value;
}
