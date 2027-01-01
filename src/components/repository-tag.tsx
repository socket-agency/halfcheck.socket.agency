import { repositoryColor } from "@/lib/project-color";
import type { RepositoryEntry } from "@/lib/repository-view";
import { cn } from "@/lib/utils";

export function RepositoryLabel({ repository, className }: { repository: RepositoryEntry; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", className)}>
      <span
        aria-hidden
        className="size-2 shrink-0 rounded-full"
        style={{ backgroundColor: repositoryColor(repository.id) }}
      />
      <span className="truncate">{repository.name}</span>
    </span>
  );
}
