"use client";

import { createContext, useContext, useMemo } from "react";
import type { ProjectScope } from "@/lib/api-paths";
import type { FeatureEntry } from "@/lib/feature-view";
import type { RepositoryEntry } from "@/lib/repository-view";
import type { SessionEntry } from "@/lib/session-view";
import type { EffectiveRole, ProjectStatus } from "@/lib/types";
import { useWorkspace } from "../../_components/workspace-provider";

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
  features: FeatureEntry[];
  sessions: SessionEntry[];
}

interface ProjectContextValue extends ProjectValue {
  peopleById: Map<string, ProjectPerson>;
  repositoryNames: Map<string, string>;
  featureNames: Map<string, string>;
  sessionNames: Map<string, string>;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function ProjectProvider({ value, children }: { value: ProjectValue; children: React.ReactNode }) {
  const followed = useWorkspace().projects.find((project) => project.id === value.project.id);
  const full = useMemo<ProjectContextValue>(() => {
    const { name, status, repositories, features, sessions } = followed ?? {
      ...value.project,
      repositories: value.repositories,
      features: value.features,
      sessions: value.sessions,
    };
    return {
      ...value,
      project: { ...value.project, name, status },
      repositories,
      features,
      sessions,
      peopleById: new Map([...value.people.agencyTeam, ...value.people.clients].map((p) => [p.id, p])),
      repositoryNames: new Map(repositories.map((repository) => [repository.id, repository.name])),
      featureNames: new Map(features.map((feature) => [feature.id, feature.name])),
      sessionNames: new Map(sessions.map((session) => [session.id, session.name])),
    };
  }, [value, followed]);
  return <ProjectContext.Provider value={full}>{children}</ProjectContext.Provider>;
}

export function useProject(): ProjectContextValue {
  const value = useContext(ProjectContext);
  if (!value) throw new Error("useProject must be used inside <ProjectProvider>");
  return value;
}
