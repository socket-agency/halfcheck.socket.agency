import { NO_REPOSITORY } from "@/lib/schemas/task";

export const GENERAL_LABEL = "General";

export interface RepositoryEntry {
  id: string;
  name: string;
}

export const GENERAL_ENTRY: RepositoryEntry = { id: NO_REPOSITORY, name: GENERAL_LABEL };

export function removalText(name: string, taskCount: number): string {
  if (taskCount === 0) return `Remove ${name}? It has no tasks.`;
  return taskCount === 1
    ? `Remove ${name}? Its 1 task moves to ${GENERAL_LABEL}.`
    : `Remove ${name}? Its ${taskCount} tasks move to ${GENERAL_LABEL}.`;
}

export function repositoryEntries(repositories: readonly RepositoryEntry[]): RepositoryEntry[] {
  return repositories.length > 0 ? [...repositories, GENERAL_ENTRY] : [];
}

export function selectedRepository(
  filter: readonly string[] | undefined,
  repositories: readonly RepositoryEntry[],
): RepositoryEntry | null {
  if (filter?.length !== 1) return null;
  return repositoryEntries(repositories).find((entry) => entry.id === filter[0]) ?? null;
}
