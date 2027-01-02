"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { Bot, ChevronDown, Search, X } from "lucide-react";
import { FeatureLabel } from "@/components/feature-tag";
import { PriorityBadge } from "@/components/priority-badge";
import { RepositoryLabel } from "@/components/repository-tag";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useFocusNext } from "@/hooks/use-focus-next";
import { featureEntries, openFirst, type FeatureEntry } from "@/lib/feature-view";
import { repositoryEntries, type RepositoryEntry } from "@/lib/repository-view";
import { sessionFilterName, type SessionEntry } from "@/lib/session-view";
import { reviewLabels, statusLabels, teamLabels } from "@/lib/task-config";
import {
  EMPTY_FILTERS,
  UNASSIGNED,
  hasActiveFilters,
  toggleFilterValue,
  type TaskFilters,
} from "@/lib/task-filters";
import { reviewKinds, taskPriorities, taskStatuses, taskTeams, type ReviewKind } from "@/lib/types";
import { cn } from "@/lib/utils";

export interface FilterPerson {
  id: string;
  name: string;
}

interface Props {
  filters: TaskFilters;
  onChange: (filters: TaskFilters) => void;
  people: { agencyTeam: FilterPerson[]; clients: FilterPerson[] };
  /** Projects to offer when the list spans an agency; omitted on a single project board. */
  projects?: { id: string; name: string }[];
  repositories?: readonly RepositoryEntry[];
  features?: readonly FeatureEntry[];
  sessions?: readonly Pick<SessionEntry, "id" | "name">[];
  /** Offer a status filter; a kanban board already shows status as columns. */
  showStatus?: boolean;
  reviews?: readonly ReviewKind[];
}

const SEARCH_DELAY_MS = 250;

function FilterMenu({
  label,
  count,
  children,
}: {
  label: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" size="sm" className={cn(count > 0 && "border-primary/50 text-foreground")} />}
      >
        {label}
        {count > 0 ? (
          <span className="rounded-full bg-primary/15 px-1.5 text-[11px] tabular-nums text-primary">{count}</span>
        ) : null}
        <ChevronDown aria-hidden data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-max max-w-72 min-w-48">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TaskFilterBar({ filters, onChange, people, projects, repositories = [], features = [], sessions = [], showStatus = false, reviews = reviewKinds }: Props) {
  const searchId = useId();
  const barId = useId();
  const focusNext = useFocusNext();
  const committed = filters.search ?? "";
  const [draft, setDraft] = useState(committed);
  const [lastCommitted, setLastCommitted] = useState(committed);
  // When the URL changes under us (Clear, back button), adopt its search text.
  if (committed !== lastCommitted) {
    setLastCommitted(committed);
    if (draft.trim() !== committed) setDraft(committed);
  }

  const latest = useRef(filters);
  useEffect(() => {
    latest.current = filters;
  }, [filters]);

  const change = (next: TaskFilters) => {
    latest.current = next;
    onChange(next);
  };
  const commitSearch = useEffectEvent((search: string | undefined) => change({ ...latest.current, search }));

  useEffect(() => {
    const next = draft.trim();
    if (next === committed) return;
    const handle = window.setTimeout(() => commitSearch(next || undefined), SEARCH_DELAY_MS);
    return () => window.clearTimeout(handle);
  }, [draft, committed]);

  const toggle = <F extends "status" | "priority" | "team" | "assignedTo" | "projectId" | "repositoryId" | "featureId" | "sessionId" | "reviewOwed">(
    field: F,
    value: NonNullable<TaskFilters[F]>[number],
  ) => change(toggleFilterValue(latest.current, field, value));
  const active = hasActiveFilters(filters);

  return (
    <div id={barId} tabIndex={-1} className="flex flex-wrap items-center gap-2 outline-none" role="group" aria-label="Filter tasks">
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          Search tasks
        </label>
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={searchId}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Search"
          className="h-7 w-44 pl-8"
        />
      </div>

      {showStatus ? (
        <FilterMenu label="Status" count={filters.status?.length ?? 0}>
          {taskStatuses.map((status) => (
            <DropdownMenuCheckboxItem
              key={status}
              checked={filters.status?.includes(status) ?? false}
              onCheckedChange={() => toggle("status", status)}
            >
              {statusLabels[status]}
            </DropdownMenuCheckboxItem>
          ))}
        </FilterMenu>
      ) : null}

      {repositories.length > 0 ? (
        <FilterMenu label="Repository" count={filters.repositoryId?.length ?? 0}>
          {repositoryEntries(repositories).map((repository) => (
            <DropdownMenuCheckboxItem
              key={repository.id}
              checked={filters.repositoryId?.includes(repository.id) ?? false}
              onCheckedChange={() => toggle("repositoryId", repository.id)}
            >
              <RepositoryLabel repository={repository} className="max-w-56" />
            </DropdownMenuCheckboxItem>
          ))}
        </FilterMenu>
      ) : null}

      {features.length > 0 ? (
        <FilterMenu label="Feature" count={filters.featureId?.length ?? 0}>
          {featureEntries(openFirst(features)).map((feature) => (
            <DropdownMenuCheckboxItem
              key={feature.id}
              checked={filters.featureId?.includes(feature.id) ?? false}
              onCheckedChange={() => toggle("featureId", feature.id)}
            >
              <FeatureLabel feature={feature} className="max-w-56" />
            </DropdownMenuCheckboxItem>
          ))}
        </FilterMenu>
      ) : null}

      <FilterMenu label="Priority" count={filters.priority?.length ?? 0}>
        {taskPriorities.map((priority) => (
          <DropdownMenuCheckboxItem
            key={priority}
            checked={filters.priority?.includes(priority) ?? false}
            onCheckedChange={() => toggle("priority", priority)}
          >
            <PriorityBadge priority={priority} />
          </DropdownMenuCheckboxItem>
        ))}
      </FilterMenu>

      <FilterMenu label="Assignee" count={filters.assignedTo?.length ?? 0}>
        <DropdownMenuCheckboxItem
          checked={filters.assignedTo?.includes(UNASSIGNED) ?? false}
          onCheckedChange={() => toggle("assignedTo", UNASSIGNED)}
        >
          Unassigned
        </DropdownMenuCheckboxItem>
        {people.agencyTeam.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Agency team</DropdownMenuLabel>
              {people.agencyTeam.map((person) => (
                <DropdownMenuCheckboxItem
                  key={person.id}
                  checked={filters.assignedTo?.includes(person.id) ?? false}
                  onCheckedChange={() => toggle("assignedTo", person.id)}
                >
                  {person.name}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
          </>
        ) : null}
        {people.clients.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Client team</DropdownMenuLabel>
              {people.clients.map((person) => (
                <DropdownMenuCheckboxItem
                  key={person.id}
                  checked={filters.assignedTo?.includes(person.id) ?? false}
                  onCheckedChange={() => toggle("assignedTo", person.id)}
                >
                  {person.name}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuGroup>
          </>
        ) : null}
      </FilterMenu>

      <FilterMenu label="Team" count={filters.team?.length ?? 0}>
        {taskTeams.map((team) => (
          <DropdownMenuCheckboxItem
            key={team}
            checked={filters.team?.includes(team) ?? false}
            onCheckedChange={() => toggle("team", team)}
          >
            {teamLabels[team]}
          </DropdownMenuCheckboxItem>
        ))}
      </FilterMenu>

      {projects && projects.length > 0 ? (
        <FilterMenu label="Project" count={filters.projectId?.length ?? 0}>
          {projects.map((project) => (
            <DropdownMenuCheckboxItem
              key={project.id}
              checked={filters.projectId?.includes(project.id) ?? false}
              onCheckedChange={() => toggle("projectId", project.id)}
            >
              {project.name}
            </DropdownMenuCheckboxItem>
          ))}
        </FilterMenu>
      ) : null}

      <FilterMenu label="Review owed" count={filters.reviewOwed?.length ?? 0}>
        <DropdownMenuGroup>
          <DropdownMenuLabel>In review and still waiting for</DropdownMenuLabel>
          {reviews.map((kind) => (
            <DropdownMenuCheckboxItem
              key={kind}
              checked={filters.reviewOwed?.includes(kind) ?? false}
              onCheckedChange={() => toggle("reviewOwed", kind)}
            >
              {reviewLabels[kind]}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
      </FilterMenu>

      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={filters.overdue}
        className={cn(filters.overdue && "border-primary/50 bg-primary/10 text-primary hover:bg-primary/15")}
        onClick={() => change({ ...latest.current, overdue: !latest.current.overdue })}
      >
        Overdue
      </Button>

      {filters.sessionId?.map((sessionId) => (
        <Button
          key={sessionId}
          type="button"
          variant="outline"
          size="sm"
          className="max-w-64 border-primary/50"
          onClick={() => {
            focusNext(barId);
            toggle("sessionId", sessionId);
          }}
        >
          <Bot aria-hidden data-icon="inline-start" />
          <span className="truncate">
            <span className="sr-only">Remove the filter: </span>
            Session: {sessionFilterName(sessionId, sessions)}
          </span>
          <X aria-hidden data-icon="inline-end" />
        </Button>
      ))}

      {active ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => {
            setDraft("");
            change({ ...EMPTY_FILTERS, sort: latest.current.sort, order: latest.current.order });
          }}
        >
          <X aria-hidden data-icon="inline-start" />
          Clear
        </Button>
      ) : null}
    </div>
  );
}
