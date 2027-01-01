"use client";

import { createContext, useContext, useMemo } from "react";
import type { ProjectScope } from "@/lib/api-paths";
import type { RepositoryEntry } from "@/lib/repository-view";
import type { EffectiveRole, ProjectStatus } from "@/lib/types";

export interface ProjectPerson {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: EffectiveRole;
}

export interface ProjectValue {
  scope: ProjectScope;
  project: { id: string; name: string; slug: string; status: ProjectStatus; description: string | null };
  /** The viewer's effective role on this project. */
  role: EffectiveRole;
  people: { agencyTeam: ProjectPerson[]; clients: ProjectPerson[] };
  repositories: RepositoryEntry[];
}

interface ProjectContextValue extends ProjectValue {
  peopleById: Map<string, ProjectPerson>;
  repositoryNames: Map<string, string>;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function ProjectProvider({ value, children }: { value: ProjectValue; children: React.ReactNode }) {
  const full = useMemo<ProjectContextValue>(
    () => ({
      ...value,
      peopleById: new Map([...value.people.agencyTeam, ...value.people.clients].map((p) => [p.id, p])),
      repositoryNames: new Map(value.repositories.map((repository) => [repository.id, repository.name])),
    }),
    [value],
  );
  return <ProjectContext.Provider value={full}>{children}</ProjectContext.Provider>;
}

export function useProject(): ProjectContextValue {
  const value = useContext(ProjectContext);
  if (!value) throw new Error("useProject must be used inside <ProjectProvider>");
  return value;
}
