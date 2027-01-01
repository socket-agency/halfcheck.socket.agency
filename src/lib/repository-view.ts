import { repositoryColorAt } from "@/lib/project-color";
import { NO_REPOSITORY } from "@/lib/schemas/task";

export const GENERAL_LABEL = "General";

export interface RepositoryEntry {
  id: string;
  name: string;
  color: string;
}

export const GENERAL_ENTRY: RepositoryEntry = { id: NO_REPOSITORY, name: GENERAL_LABEL, color: "var(--muted-foreground)" };

export function withColors(repositoriesInListOrder: readonly { id: string; name: string }[]): RepositoryEntry[] {
  return repositoriesInListOrder.map(({ id, name }, place) => ({ id, name, color: repositoryColorAt(place) }));
}

export function removalText(name: string, taskCount: number, destination = GENERAL_LABEL): string {
  if (taskCount === 0) return `Remove ${name}? It has no tasks.`;
  return taskCount === 1
    ? `Remove ${name}? Its 1 task moves to ${destination}.`
    : `Remove ${name}? Its ${taskCount} tasks move to ${destination}.`;
}

export function repositoryEntries(repositories: readonly RepositoryEntry[]): RepositoryEntry[] {
  return repositories.length > 0 ? [...repositories, GENERAL_ENTRY] : [];
}

export function projectRepositoryId(repositoryId: string | null, repositories: readonly RepositoryEntry[]): string | null {
  return repositories.find(({ id }) => id === repositoryId)?.id ?? null;
}

export function selectedRepository(
  filter: readonly string[] | undefined,
  repositories: readonly RepositoryEntry[],
): RepositoryEntry | null {
  const known = knownRepositoryIds(filter, repositories);
  if (known?.length !== 1) return null;
  return repositoryEntries(repositories).find((entry) => entry.id === known[0]) ?? null;
}

export function knownRepositoryIds(
  filter: readonly string[] | undefined,
  repositories: readonly RepositoryEntry[],
): string[] | undefined {
  const entries = repositoryEntries(repositories);
  const known = filter?.filter((id) => entries.some((entry) => entry.id === id)) ?? [];
  return known.length > 0 ? known : undefined;
}
