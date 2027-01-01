import { repositoryColor } from "@/lib/project-color";
import type { RepositoryEntry } from "@/lib/repository-view";
import { cn } from "@/lib/utils";

export function RepositoryLabel({ repository, className }: { repository: RepositoryEntry; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", className)}>
      <span
        aria-hidden
        className="size-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: repositoryColor(repository.id) }}
      />
      <span className="truncate">{repository.name}</span>
    </span>
  );
}

export function RepositoryTag({ repository, className }: { repository: RepositoryEntry; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full min-w-0 rounded-full border border-border bg-accent/50 px-2 py-0.5 text-[11px] leading-4 text-muted-foreground",
        className,
      )}
    >
      <RepositoryLabel repository={repository} />
    </span>
  );
}
