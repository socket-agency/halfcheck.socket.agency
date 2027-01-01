"use client";

import { createContext, useContext, useMemo } from "react";
import { useFollowedValue, type ChangeValue } from "@/hooks/use-followed-value";
import { workspaceApi } from "@/lib/api-paths";
import type { WorkspaceValue } from "@/lib/workspace-value";

interface WorkspaceContextValue extends WorkspaceValue {
  ownProjectSlug: string | null;
  changeWorkspace: ChangeValue<WorkspaceValue>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({
  workspace,
  ownProjectSlug,
  children,
}: {
  workspace: WorkspaceValue;
  ownProjectSlug: string | null;
  children: React.ReactNode;
}) {
  const { value: followed, change } = useFollowedValue(workspaceApi(workspace.agency.slug), workspace, "structure");
  const value = useMemo(() => ({ ...followed, ownProjectSlug, changeWorkspace: change }), [followed, ownProjectSlug, change]);
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace must be used inside <WorkspaceProvider>");
  return value;
}
