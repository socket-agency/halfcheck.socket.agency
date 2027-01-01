"use client";

import { RepositoryLabel } from "@/components/repository-tag";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GENERAL_ENTRY } from "@/lib/repository-view";
import { cn } from "@/lib/utils";
import { useProject } from "./project-provider";

export function RepositoryPicker({
  id,
  value,
  onChange,
  disabled,
  className,
}: {
  id: string;
  value: string | null;
  onChange: (repositoryId: string | null) => void;
  disabled?: boolean;
  className?: string;
}) {
  const { repositories } = useProject();
  const entryOf = (repositoryId: string | null) =>
    repositories.find((repository) => repository.id === repositoryId) ?? GENERAL_ENTRY;
  const valueNotOffered = repositories.some((repository) => repository.id === value) ? null : value;

  return (
    <Select key={valueNotOffered} value={value} onValueChange={(next) => onChange(next)} disabled={disabled}>
      <SelectTrigger id={id} size="sm" className={cn("max-w-48", className)}>
        <SelectValue>{(current: string | null) => <RepositoryLabel repository={entryOf(current)} />}</SelectValue>
      </SelectTrigger>
      <SelectContent align="start" className="w-max max-w-72">
        <SelectItem value={null}>
          <RepositoryLabel repository={GENERAL_ENTRY} className="max-w-56" />
        </SelectItem>
        {repositories.map((repository) => (
          <SelectItem key={repository.id} value={repository.id}>
            <RepositoryLabel repository={repository} className="max-w-56" />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
