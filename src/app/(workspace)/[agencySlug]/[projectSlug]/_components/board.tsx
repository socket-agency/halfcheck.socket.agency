"use client";

import { useEffect, useId, useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { RefreshError } from "@/components/refresh-error";
import { RepositoryLabel } from "@/components/repository-tag";
import { TaskFilterBar } from "@/components/task-filter-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLiveRefresh } from "@/hooks/use-live-refresh";
import { useTasks } from "@/hooks/use-tasks";
import { useTasksChanged } from "@/hooks/use-tasks-changed";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { taskPageUrl } from "@/lib/api-paths";
import { boardCollision } from "@/lib/board-collision";
import { dragAnnouncements } from "@/lib/drag-announcements";
import { computeMove, moveBack, moveToNextColumn, wayBack, type WayBack } from "@/lib/board-move";
import { canCreateInColumn, canReorder } from "@/lib/permissions";
import { knownRepositoryIds, selectedRepository } from "@/lib/repository-view";
import { reviewsVisibleTo } from "@/lib/reviews";
import { statusLabels } from "@/lib/task-config";
import { NO_REPOSITORY, applyTaskFilters, compareByPlace, hasActiveFilters } from "@/lib/task-filters";
import { taskStatuses, type Task, type TaskStatus } from "@/lib/types";
import { useColumnSorts } from "@/hooks/use-column-sorts";
import { columnSortLabels, sortColumn } from "@/lib/column-sort";
import { Column } from "./column";
import { useProject } from "./project-provider";
import { TaskCard } from "./task-card";
import { NEW_TASK_BUTTON_ID, TaskDetailDialog } from "./task-detail-dialog";

const LISTEN_BEFORE_THE_PAGE = { capture: true };
const LEAVING_EVENTS = ["click", "keydown"] as const;

type NewTask = Parameters<ReturnType<typeof useTasks>["createTask"]>[0];

/** The task id named by the current URL, if the board is showing one. */
function selectedFromPath(pathname: string): string | null {
  const match = /\/tasks\/([^/]+)\/?$/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

const isStatus = (value: unknown): value is TaskStatus =>
  typeof value === "string" && (taskStatuses as readonly string[]).includes(value);

/** Which column a drop target belongs to: the column itself, or the column of the card under the pointer. */
function targetOf(over: DragEndEvent["over"]): { status: TaskStatus; overTaskId: string | null } | null {
  if (!over) return null;
  if (isStatus(over.id)) return { status: over.id, overTaskId: null };
  const task = over.data.current?.task as Task | undefined;
  return task ? { status: task.status, overTaskId: task.id } : null;
}

export function ProjectBoard({ initialTasks }: { initialTasks: Task[] }) {
  const { scope, project, role, people, repositories } = useProject();
  const { tasks, error, refresh, follow, holdTasks, createTask, moveTask, setTaskStatus, setHumanReview, currentTasks, replaceTask, removeTask } = useTasks(scope, initialTasks);
  const { filters: addressFilters, setFilters, pathname } = useUrlFilters();
  const filters = useMemo(
    () => ({ ...addressFilters, repositoryId: knownRepositoryIds(addressFilters.repositoryId, repositories) }),
    [addressFilters, repositories],
  );
  const filtered = hasActiveFilters(filters);
  const repository = selectedRepository(filters.repositoryId, repositories);
  const shownRepositoryId = repository && repository.id !== NO_REPOSITORY ? repository.id : undefined;
  const visibleTasks = useMemo(() => applyTaskFilters(tasks, filters), [tasks, filters]);
  const selectedTaskId = selectedFromPath(pathname);
  const quickAddId = useId();
  const dragContextId = useId();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overStatus, setOverStatus] = useState<TaskStatus | null>(null);
  const draggable = canReorder(role);
  const { sorts, setSort } = useColumnSorts(project.id);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const announcements = useMemo(() => dragAnnouncements(tasks), [tasks]);

  useLiveRefresh(follow);
  useTasksChanged(() => void refresh());

  const byStatus = useMemo(() => {
    const groups = new Map<TaskStatus, Task[]>(taskStatuses.map((status) => [status, []]));
    for (const task of visibleTasks) groups.get(task.status)?.push(task);
    for (const status of taskStatuses) groups.set(status, sortColumn(groups.get(status) ?? [], sorts[status] ?? "manual"));
    return groups;
  }, [visibleTasks, sorts]);

  useEffect(() => {
    if (justCreatedId === null || selectedTaskId !== justCreatedId) return;
    return () => setJustCreatedId(null);
  }, [selectedTaskId, justCreatedId]);

  function openTask(taskId: string | null) {
    window.history.pushState(null, "", `${taskPageUrl(scope, taskId)}${window.location.search}`);
  }

  function handleDragStart(event: DragStartEvent) {
    holdTasks(true);
    setActiveId(String(event.active.id));
  }

  function endDrag() {
    holdTasks(false);
    setActiveId(null);
    setOverStatus(null);
  }

  function handleDragOver(event: DragOverEvent) {
    setOverStatus(targetOf(event.over)?.status ?? null);
  }

  async function handleDragEnd(event: DragEndEvent) {
    endDrag();
    const taskId = String(event.active.id);
    const task = tasks.find((candidate) => candidate.id === taskId);
    const target = targetOf(event.over);
    if (!task || !target) return;

    const targetSort = sorts[target.status];
    if (targetSort) {
      if (task.status !== target.status) await setTaskStatus(taskId, target.status).catch(reportMoveFailure);
      else if (target.overTaskId !== null && target.overTaskId !== taskId) {
        toast.info(`This column is in "${columnSortLabels[targetSort]}" order`, {
          description: "Choose Manual order in the column's header to arrange cards by hand.",
        });
      }
      return;
    }

    const move = computeMove({
      taskId,
      fromStatus: task.status,
      target,
      visibleTargetColumn: byStatus.get(target.status) ?? [],
      fullTargetColumn: tasks.filter((candidate) => candidate.status === target.status).sort(compareByPlace),
    });
    if (!move) return;
    await moveTask(taskId, move).catch(reportMoveFailure);
  }

  const reportMoveFailure = (failure: unknown) =>
    toast.error(failure instanceof Error ? failure.message : "Could not move the task");

  async function undoMove(taskId: string, way: WayBack) {
    try {
      await moveTask(taskId, moveBack(currentTasks(), way));
    } catch {
      await setTaskStatus(taskId, way.status, way.deployNote).catch(reportMoveFailure);
    }
  }

  async function handleMoveNext(taskId: string) {
    const forward = moveToNextColumn(tasks, taskId);
    const way = wayBack(tasks, taskId);
    if (!forward || !way) return;
    try {
      await setTaskStatus(taskId, forward.status);
    } catch (failure) {
      reportMoveFailure(failure);
      return;
    }
    toast.success(`Moved to ${statusLabels[forward.status]}`, {
      id: `moved-${taskId}`,
      action: { label: "Undo", onClick: () => void undoMove(taskId, way) },
    });
  }

  async function addTask(input: NewTask, opensAfter: boolean, form: HTMLElement | null): Promise<boolean> {
    let left = false;
    const noteLeaving = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !form?.contains(event.target as Node)) left = true;
    };
    for (const name of LEAVING_EVENTS) window.addEventListener(name, noteLeaving, LISTEN_BEFORE_THE_PAGE);
    try {
      const task = await createTask({ repositoryId: shownRepositoryId, ...input });
      if (opensAfter && !left && window.location.pathname === taskPageUrl(scope, null)) {
        setJustCreatedId(task.id);
        openTask(task.id);
      } else if (opensAfter) {
        toast.success("Task added");
      } else if (applyTaskFilters([task], filters).length === 0) {
        toast.success("Task added", { description: "The filters hide it on this board." });
      }
      return true;
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : "Could not add the task", { description: input.title });
      return false;
    } finally {
      for (const name of LEAVING_EVENTS) window.removeEventListener(name, noteLeaving, LISTEN_BEFORE_THE_PAGE);
    }
  }

  async function handleQuickAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    setCreating(true);
    if (await addTask({ title: trimmed }, true, event.currentTarget)) {
      setTitle("");
      setAdding(false);
    }
    setCreating(false);
  }

  const selectedTask = selectedTaskId ? (tasks.find((task) => task.id === selectedTaskId) ?? null) : null;
  const activeTask = activeId ? (tasks.find((task) => task.id === activeId) ?? null) : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="flex min-w-0 items-center gap-2 text-lg font-semibold">
            <span className="truncate">{project.name}</span>
            {repository ? (
              <>
                <span className="font-normal text-muted-foreground">/</span>
                <RepositoryLabel repository={repository} />
              </>
            ) : null}
          </h1>
          <span className="shrink-0 rounded-full bg-accent px-2.5 py-0.5 text-xs tabular-nums text-muted-foreground">
            {filtered ? `${visibleTasks.length} of ${tasks.length}` : tasks.length} {tasks.length === 1 ? "task" : "tasks"}
          </span>
        </div>
        {adding ? (
          <form onSubmit={handleQuickAdd} className="flex items-center gap-2">
            <label htmlFor={quickAddId} className="sr-only">
              Task title
            </label>
            <Input
              id={quickAddId}
              autoFocus
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setAdding(false);
                  setTitle("");
                }
              }}
              placeholder="What needs doing?"
              maxLength={500}
              disabled={creating}
              className="w-64"
            />
            <Button type="submit" disabled={creating || !title.trim()} className="hover:bg-primary/90">
              {creating ? "Adding…" : "Add"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setAdding(false);
                setTitle("");
              }}
              disabled={creating}
            >
              Cancel
            </Button>
          </form>
        ) : (
          <Button id={NEW_TASK_BUTTON_ID} variant="outline" onClick={() => setAdding(true)}>
            <Plus aria-hidden data-icon="inline-start" />
            New task
          </Button>
        )}
      </header>

      <div className="border-b border-border px-4 py-2 sm:px-6">
        <TaskFilterBar filters={filters} onChange={setFilters} people={people} repositories={repositories} reviews={reviewsVisibleTo(role)} />
      </div>

      {error ? (
        <RefreshError error={error} onRetry={() => void refresh()} className="mx-4 mt-4 rounded-lg px-3 py-2 sm:mx-6" />
      ) : null}

      <div className="min-h-0 flex-1 overflow-x-auto p-4 sm:p-6">
        <DndContext
          id={dragContextId}
          sensors={sensors}
          collisionDetection={boardCollision}
          accessibility={{ announcements }}
          onDragStart={handleDragStart}
          onDragOver={handleDragOver}
          onDragEnd={(event) => void handleDragEnd(event)}
          onDragCancel={endDrag}
        >
          <div className="flex h-full gap-4">
            {taskStatuses.map((status) => (
              <Column
                key={status}
                status={status}
                tasks={byStatus.get(status) ?? []}
                sort={sorts[status] ?? "manual"}
                onSortChange={(sort) => setSort(status, sort)}
                onOpen={openTask}
                onMoveNext={draggable ? (taskId) => void handleMoveNext(taskId) : undefined}
                onToggleHumanReview={
                  draggable
                    ? (taskId, passed) =>
                        void setHumanReview(taskId, passed).catch((failure: unknown) =>
                          toast.error(failure instanceof Error ? failure.message : "Could not save the review"),
                        )
                    : undefined
                }
                onAddTask={
                  canCreateInColumn(role, status)
                    ? (title, after, draft) => addTask({ title, status, place: "bottom" }, after === "open", draft)
                    : undefined
                }
                showRepository={repository === null}
                draggable={draggable}
                emptyLabel={filtered ? "No matches" : "Nothing here yet."}
                highlighted={overStatus === status && activeTask?.status !== status}
              />
            ))}
          </div>
          <DragOverlay>
            {activeTask ? (
              <div className="w-72 rotate-1 opacity-95">
                <TaskCard task={activeTask} onOpen={() => {}} showRepository={repository === null} dragging />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>

      {selectedTaskId ? (
        <TaskDetailDialog
          key={selectedTaskId}
          taskId={selectedTaskId}
          initialTask={selectedTask}
          justCreated={selectedTaskId === justCreatedId}
          onClose={() => openTask(null)}
          onChanged={replaceTask}
          onDeleted={(taskId) => {
            removeTask(taskId);
            openTask(null);
          }}
        />
      ) : null}
    </div>
  );
}
