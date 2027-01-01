"use client";

import { useMemo } from "react";
import Link from "next/link";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { FeatureTag } from "@/components/feature-tag";
import { PriorityBadge } from "@/components/priority-badge";
import { RefreshError } from "@/components/refresh-error";
import { RepositoryTag } from "@/components/repository-tag";
import { TaskFilterBar } from "@/components/task-filter-bar";
import { UserAvatar } from "@/components/user-avatar";
import { useFollowedList } from "@/hooks/use-followed-list";
import { useLiveRefresh } from "@/hooks/use-live-refresh";
import { useTasksChanged } from "@/hooks/use-tasks-changed";
import { allTasksApi } from "@/lib/api-paths";
import { formatDueDate, formatRelativeTime, isOverdue } from "@/lib/dates";
import type { Person } from "@/lib/data/members";
import { projectColor } from "@/lib/project-color";
import { statusColors, statusLabels } from "@/lib/task-config";
import {
  applyTaskFilters,
  compareTasks,
  hasActiveFilters,
  type TaskSortField,
} from "@/lib/task-filters";
import { useUrlFilters } from "@/hooks/use-url-filters";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useWorkspace } from "../../_components/workspace-provider";

interface Props {
  agencySlug: string;
  initialTasks: Task[];
  people: { agencyTeam: Person[]; clients: Person[] };
}

const columnHelper = createColumnHelper<Task>();

/** Column ids double as the URL `sort` values, so a header click is one URL change. */
const SORTABLE: ReadonlySet<string> = new Set<TaskSortField>(["title", "priority", "dueDate", "updatedAt"]);

export function AllTasksTable({ agencySlug, initialTasks, people }: Props) {
  const { projects } = useWorkspace();
  const { items: tasks, error, refresh, follow } = useFollowedList<Task>({
    url: allTasksApi(agencySlug),
    field: "tasks",
    failureText: "Could not load tasks",
    initial: initialTasks,
  });
  useLiveRefresh(follow, { shows: ({ projectId }) => projectId !== null });
  useTasksChanged(() => void refresh());
  const { filters, setFilters } = useUrlFilters();
  const filtered = hasActiveFilters(filters);

  const projectById = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);
  const repositoryById = useMemo(
    () => new Map(projects.flatMap((project) => project.repositories.map((repository) => [repository.id, repository]))),
    [projects],
  );
  const featureById = useMemo(
    () => new Map(projects.flatMap((project) => project.features.map((feature) => [feature.id, feature]))),
    [projects],
  );
  const personById = useMemo(
    () => new Map([...people.agencyTeam, ...people.clients].map((person) => [person.id, person])),
    [people],
  );

  const rows = useMemo(
    () => applyTaskFilters(tasks, filters).sort(compareTasks(filters.sort, filters.order)),
    [tasks, filters],
  );

  const columns = useMemo(
    () => [
      columnHelper.accessor("title", {
        id: "title",
        header: "Task",
        cell: ({ row }) => {
          const project = projectById.get(row.original.projectId);
          return project ? (
            <Link
              href={`/${agencySlug}/${project.slug}/tasks/${row.original.id}`}
              className="block max-w-md truncate font-medium outline-none hover:underline focus-visible:underline"
            >
              {row.original.title}
            </Link>
          ) : (
            <span className="block max-w-md truncate font-medium">{row.original.title}</span>
          );
        },
      }),
      columnHelper.accessor("projectId", {
        id: "project",
        header: "Project",
        cell: ({ row, getValue }) => {
          const project = projectById.get(getValue());
          const repository = repositoryById.get(row.original.repositoryId ?? "");
          const feature = featureById.get(row.original.featureId ?? "");
          return project ? (
            <div className="space-y-1">
              <span className="flex items-center gap-2 text-muted-foreground">
                <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: projectColor(project.slug) }} />
                <span className="truncate">{project.name}</span>
              </span>
              {repository || feature ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {repository ? <RepositoryTag repository={repository} className="max-w-48" /> : null}
                  {feature ? <FeatureTag feature={feature} className="max-w-48" /> : null}
                </div>
              ) : null}
            </div>
          ) : null;
        },
      }),
      columnHelper.accessor("status", {
        id: "status",
        header: "Status",
        cell: ({ getValue }) => (
          <span className="flex items-center gap-2">
            <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: statusColors[getValue()] }} />
            {statusLabels[getValue()]}
          </span>
        ),
      }),
      columnHelper.accessor("priority", {
        id: "priority",
        header: "Priority",
        cell: ({ getValue }) => <PriorityBadge priority={getValue()} />,
      }),
      columnHelper.accessor("assignedTo", {
        id: "assignee",
        header: "Assignee",
        cell: ({ getValue }) => {
          const assignedTo = getValue();
          const person = assignedTo ? personById.get(assignedTo) : undefined;
          return person ? (
            <span className="flex items-center gap-2">
              <UserAvatar name={person.name} avatarUrl={person.avatarUrl} size="sm" />
              <span className="truncate">{person.name}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">{assignedTo ? "No longer on the team" : "Unassigned"}</span>
          );
        },
      }),
      columnHelper.accessor("dueDate", {
        id: "dueDate",
        header: "Due",
        cell: ({ row }) => {
          const label = formatDueDate(row.original.dueDate);
          if (!label) return <span className="text-muted-foreground">None</span>;
          const overdue = isOverdue(row.original.dueDate, row.original.status);
          return <span className={cn("tabular-nums", overdue && "text-primary")}>{label}</span>;
        },
      }),
      columnHelper.accessor("updatedAt", {
        id: "updatedAt",
        header: "Updated",
        cell: ({ getValue }) => <span className="text-muted-foreground">{formatRelativeTime(getValue())}</span>,
      }),
    ],
    [agencySlug, projectById, repositoryById, featureById, personById],
  );

  const sorting: SortingState = [{ id: filters.sort, desc: filters.order === "desc" }];
  const table = useReactTable({
    data: rows,
    columns,
    getRowId: (task) => task.id,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    state: { sorting },
  });

  function toggleSort(columnId: string) {
    if (!SORTABLE.has(columnId)) return;
    const sort = columnId as TaskSortField;
    setFilters((current) => ({ ...current, sort, order: current.sort === sort && current.order === "asc" ? "desc" : "asc" }));
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">All tasks</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {filtered ? `${rows.length} of ${tasks.length}` : tasks.length}{" "}
            {tasks.length === 1 ? "task" : "tasks"} across {projects.length}{" "}
            {projects.length === 1 ? "project" : "projects"}
          </p>
        </div>
      </div>

      <TaskFilterBar filters={filters} onChange={setFilters} people={people} projects={projects} showStatus />

      {error ? (
        <RefreshError error={error} onRetry={() => void refresh()} className="rounded-lg px-3 py-2" />
      ) : null}

      {tasks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <p className="text-base font-medium">No tasks yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Tasks added to any project will show up here.
          </p>
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <p className="text-base font-medium">No matches</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Try fewer filters or a different search.</p>
        </div>
      ) : (
        <>
          <ul aria-label="Tasks" className="divide-y divide-border rounded-xl border border-border sm:hidden">
            {rows.map((task) => {
              const project = projectById.get(task.projectId);
              const person = task.assignedTo ? personById.get(task.assignedTo) : undefined;
              const due = formatDueDate(task.dueDate);
              const repository = repositoryById.get(task.repositoryId ?? "");
              const feature = featureById.get(task.featureId ?? "");
              return (
                <li key={task.id} className="space-y-2 px-4 py-3">
                  {project ? (
                    <Link
                      href={`/${agencySlug}/${project.slug}/tasks/${task.id}`}
                      className="block text-sm font-medium break-words outline-none hover:underline focus-visible:underline"
                    >
                      {task.title}
                    </Link>
                  ) : (
                    <span className="block text-sm font-medium break-words">{task.title}</span>
                  )}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1.5 text-foreground">
                      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: statusColors[task.status] }} />
                      {statusLabels[task.status]}
                    </span>
                    <PriorityBadge priority={task.priority} />
                    {project ? (
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: projectColor(project.slug) }} />
                        <span className="truncate">{project.name}</span>
                      </span>
                    ) : null}
                    {repository ? <RepositoryTag repository={repository} /> : null}
                    {feature ? <FeatureTag feature={feature} /> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>{person ? person.name : task.assignedTo ? "No longer on the team" : "Unassigned"}</span>
                    {due ? (
                      <span className={cn("tabular-nums", isOverdue(task.dueDate, task.status) && "text-primary")}>Due {due}</span>
                    ) : null}
                    <span>Updated {formatRelativeTime(task.updatedAt)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto rounded-xl border border-border sm:block">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="bg-card text-left text-xs text-muted-foreground">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => {
                      const sortable = SORTABLE.has(header.column.id);
                      const active = filters.sort === header.column.id;
                      const label = flexRender(header.column.columnDef.header, header.getContext());
                      return (
                        <th
                          key={header.id}
                          scope="col"
                          aria-sort={active ? (filters.order === "asc" ? "ascending" : "descending") : undefined}
                          className="px-3 py-2 font-medium first:pl-4 last:pr-4"
                        >
                          {sortable ? (
                            <button
                              type="button"
                              onClick={() => toggleSort(header.column.id)}
                              className={cn(
                                "-mx-1.5 inline-flex items-center gap-1 rounded px-1.5 py-0.5 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                                active && "text-foreground",
                              )}
                            >
                              {label}
                              {active ? (
                                filters.order === "asc" ? (
                                  <ArrowUp aria-hidden className="size-3.5" />
                                ) : (
                                  <ArrowDown aria-hidden className="size-3.5" />
                                )
                              ) : (
                                <ArrowUpDown aria-hidden className="size-3.5 opacity-50" />
                              )}
                            </button>
                          ) : (
                            label
                          )}
                        </th>
                      );
                    })}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y divide-border">
                {table.getRowModel().rows.map((row) => (
                  <tr key={row.id} className="transition-colors hover:bg-accent/50">
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-3 py-2.5 align-middle first:pl-4 last:pr-4">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
