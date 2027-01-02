"use client";

import { useEffect, useEffectEvent, useId, useMemo, useState } from "react";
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
import { SessionLaneName } from "@/components/session-tag";
import { TaskFilterBar } from "@/components/task-filter-bar";
import { Button } from "@/components/ui/button";
import { useLiveRefresh } from "@/hooks/use-live-refresh";
import { useTasks } from "@/hooks/use-tasks";
import { useTasksChanged } from "@/hooks/use-tasks-changed";
import { useUrlFilters } from "@/hooks/use-url-filters";
import { taskPageUrl } from "@/lib/api-paths";
import { boardCollision } from "@/lib/board-collision";
import { dragAnnouncements } from "@/lib/drag-announcements";
import { featureIdOfNewTask, knownFeatureIds } from "@/lib/feature-view";
import { computeMove, moveBack, moveToNextColumn, wayBack, type WayBack } from "@/lib/board-move";
import { isBusyElsewhere, isNewTaskKey } from "@/lib/new-task-key";
import { canCreateInColumn, canReorder, seesSessions } from "@/lib/permissions";
import { knownRepositoryIds, selectedRepository } from "@/lib/repository-view";
import { reviewsVisibleTo } from "@/lib/reviews";
import { statusLabels } from "@/lib/task-config";
import { knownSessionIds } from "@/lib/session-view";
import { applyTaskFilters, compareByPlace, hasActiveFilters, NO_SESSION } from "@/lib/task-filters";
import { taskStatuses, type Task, type TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useColumnSorts } from "@/hooks/use-column-sorts";
import { columnSortLabels, sortColumn } from "@/lib/column-sort";
import { useBoardView } from "@/hooks/use-board-view";
import { useHydrated } from "@/hooks/use-hydrated";
import { availableViews, markStoredLanesScript } from "@/lib/board-view";
import { cellName, groupingByFeature, groupingByRepository, groupingBySession, groupIntoLanes, leftOutNote, parseCellId, storedIdOf } from "@/lib/board-lanes";
import { BoardLanes, type BoardLanesProps } from "./board-lanes";
import { Column, ColumnCards, ColumnHeader, type ColumnCardsProps, type ColumnHeaderProps } from "./column";
import { FeatureLanes } from "./feature-lanes";
import { useProject } from "./project-provider";
import { SessionsMenu } from "./sessions-menu";
import { TaskCard } from "./task-card";
import { TaskComposer } from "./task-composer";
import { NEW_TASK_BUTTON_ID, TaskDetailDialog } from "./task-detail-dialog";
import { useSessions } from "./use-sessions";
import { ViewSwitch } from "./view-switch";

const HIDDEN_WHILE_LANES_LOAD = "group-data-[stored-view]/board:invisible";
const LISTEN_BEFORE_THE_PAGE = { capture: true };
const LEAVING_EVENTS = ["click", "keydown"] as const;

type NewTask = Parameters<ReturnType<typeof useTasks>["createTask"]>[0];

/** The task id named by the current URL, if the board is showing one. */
function selectedFromPath(pathname: string): string | null {
  const match = /\/tasks\/([^/]+)\/?$/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

/** Which column a drop target belongs to: the column itself, or the column of the card under the pointer. */
function targetOf(over: DragEndEvent["over"]): { status: TaskStatus; overTaskId: string | null } | null {
  if (!over) return null;
  const cell = parseCellId(over.id);
  if (cell) return { status: cell.status, overTaskId: null };
  const task = over.data.current?.task as Task | undefined;
  return task ? { status: task.status, overTaskId: task.id } : null;
}

export function ProjectBoard({ initialTasks }: { initialTasks: Task[] }) {
  const { scope, project, role, people, repositories, features, sessions } = useProject();
  const { tasks, error, refresh, follow, holdTasks, createTask, moveTask, setTaskStatus, setHumanReview, currentTasks, replaceTask, removeTask } = useTasks(scope, initialTasks);
  const { filters: addressFilters, setFilters, pathname } = useUrlFilters();
  const [sessionsShown, setSessionsShown] = useState(false);
  const mayAskForSessions = seesSessions(role);
  const namesSessionNotHeld = addressFilters.sessionId?.some((id) => id !== NO_SESSION && !sessions.some((session) => session.id === id)) ?? false;
  const sessionList = useSessions(scope, project.id, mayAskForSessions && (sessionsShown || namesSessionNotHeld));
  const namedSessions = useMemo(() => [...sessions, ...sessionList.sessions], [sessions, sessionList.sessions]);
  const filters = useMemo(
    () => ({
      ...addressFilters,
      repositoryId: knownRepositoryIds(addressFilters.repositoryId, repositories),
      featureId: knownFeatureIds(addressFilters.featureId, features),
      sessionId: mayAskForSessions
        ? knownSessionIds(addressFilters.sessionId, [...namedSessions.map(({ id }) => id), ...tasks.flatMap(({ sessionId }) => sessionId ?? [])])
        : undefined,
    }),
    [addressFilters, repositories, features, mayAskForSessions, namedSessions, tasks],
  );
  const filtered = hasActiveFilters(filters);
  const repository = selectedRepository(filters.repositoryId, repositories);
  const shownRepositoryId = repository ? storedIdOf(repository.id) : null;
  const shownFeatureId = featureIdOfNewTask(filters.featureId, features);
  const visibleTasks = useMemo(() => applyTaskFilters(tasks, filters), [tasks, filters]);
  const selectedTaskId = selectedFromPath(pathname);
  const dragContextId = useId();
  const [composing, setComposing] = useState(false);
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overStatus, setOverStatus] = useState<TaskStatus | null>(null);
  const draggable = canReorder(role);
  const { sorts, setSort } = useColumnSorts(project.id);
  const offersSessions = mayAskForSessions && (sessions.length > 0 || sessionsShown || addressFilters.sessionId !== undefined);
  const views = availableViews({ hasRepositories: repositories.length > 0, hasOpenSessions: mayAskForSessions && sessions.length > 0 });
  const { view, setView, collapsedLanes, setLaneCollapsed } = useBoardView(project.id, views);
  const hydrated = useHydrated();
  const untilHydrated = hydrated ? undefined : HIDDEN_WHILE_LANES_LOAD;
  const showRepository = view !== "lanes" && repository === null;
  const showFeature = view !== "features";
  const showSession = view !== "sessions";
  const grouping = useMemo(() => {
    if (view === "lanes") return groupingByRepository(repositories, filters.repositoryId);
    if (view === "sessions") return groupingBySession(sessions, filters.sessionId);
    return view === "features" ? groupingByFeature(features, filters.featureId) : null;
  }, [view, repositories, features, sessions, filters.repositoryId, filters.featureId, filters.sessionId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const announcements = useMemo(() => {
    if (!grouping) return dragAnnouncements(tasks);
    return dragAnnouncements(tasks, (task) => {
      const laneId = grouping.laneIdOf(task);
      return grouping.entries.find(({ id }) => id === laneId)?.name ?? null;
    });
  }, [tasks, grouping]);

  useLiveRefresh(follow, { shows: ({ projectId }) => projectId === project.id });
  useTasksChanged(() => void refresh());

  const byStatus = useMemo(() => {
    const groups = new Map<TaskStatus, Task[]>(taskStatuses.map((status) => [status, []]));
    for (const task of visibleTasks) groups.get(task.status)?.push(task);
    for (const status of taskStatuses) groups.set(status, sortColumn(groups.get(status) ?? [], sorts[status] ?? "manual"));
    return groups;
  }, [visibleTasks, sorts]);
  const lanes = useMemo(() => (grouping ? groupIntoLanes(byStatus, grouping) : []), [grouping, byStatus]);

  useEffect(() => {
    if (justCreatedId === null || selectedTaskId !== justCreatedId) return;
    return () => setJustCreatedId(null);
  }, [selectedTaskId, justCreatedId]);

  const openComposerByKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || !isNewTaskKey(event) || activeId !== null || isBusyElsewhere(event.target)) return;
    event.preventDefault();
    setComposing(true);
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => openComposerByKey(event);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function selectSession(sessionId: string) {
    const isShownAlone = filters.sessionId?.length === 1 && filters.sessionId[0] === sessionId;
    setFilters((current) => ({ ...current, sessionId: isShownAlone ? undefined : [sessionId] }));
    setSessionsShown(false);
  }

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

    const shownCards = grouping
      ? lanes.find((lane) => lane.entry.id === grouping.laneIdOf(task))?.cells.get(target.status)
      : byStatus.get(target.status);
    const move = computeMove({
      taskId,
      fromStatus: task.status,
      target,
      visibleTargetColumn: shownCards ?? [],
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
      const task = await createTask({ repositoryId: shownRepositoryId, featureId: shownFeatureId, ...input });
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

  const selectedTask = selectedTaskId ? (tasks.find((task) => task.id === selectedTaskId) ?? null) : null;
  const activeTask = activeId ? (tasks.find((task) => task.id === activeId) ?? null) : null;

  const headerOf = (status: TaskStatus): ColumnHeaderProps => ({
    status,
    count: grouping
      ? lanes.reduce((count, lane) => count + (lane.cells.get(status)?.length ?? 0), 0)
      : (byStatus.get(status)?.length ?? 0),
    sort: sorts[status] ?? "manual",
    onSortChange: (sort) => setSort(status, sort),
  });

  const activeLaneId = activeTask && grouping ? grouping.laneIdOf(activeTask) : undefined;

  const cardsOf = (status: TaskStatus, laneId?: string): ColumnCardsProps => ({
    status,
    laneId,
    name: statusLabels[status],
    tasks: byStatus.get(status) ?? [],
    sort: sorts[status] ?? "manual",
    onOpen: openTask,
    onMoveNext: draggable ? (taskId) => void handleMoveNext(taskId) : undefined,
    onToggleHumanReview: draggable
      ? (taskId, passed) =>
          void setHumanReview(taskId, passed).catch((failure: unknown) =>
            toast.error(failure instanceof Error ? failure.message : "Could not save the review"),
          )
      : undefined,
    onAddTask: canCreateInColumn(role, status)
      ? (title, after, draft) =>
          addTask(
            { title, status, place: "bottom", ...(laneId ? grouping?.fieldsOfNewTask(laneId) : {}) },
            after === "open",
            draft,
          )
      : undefined,
    showRepository,
    showFeature,
    showSession,
    draggable,
    droppable: draggable && (activeLaneId === undefined || activeLaneId === laneId),
    emptyLabel: filtered ? "No matches" : "Nothing here yet.",
    highlighted: overStatus === status && activeTask?.status !== status && activeLaneId === laneId,
  });

  const laneProps: Omit<BoardLanesProps, "renderLaneName"> = {
    lanes,
    collapsedLanes,
    draggedLaneId: activeLaneId,
    onCollapse: setLaneCollapsed,
    renderHeader: (status) => <ColumnHeader {...headerOf(status)} />,
    renderCell: (status, lane) => (
      <ColumnCards
        {...cardsOf(status, lane.entry.id)}
        name={cellName(status, lane.entry)}
        tasks={lane.cells.get(status) ?? []}
      />
    ),
  };

  return (
    <div className="group/board flex h-full min-h-0 flex-col" suppressHydrationWarning>
      {!hydrated ? <script dangerouslySetInnerHTML={{ __html: markStoredLanesScript(project.id, views) }} /> : null}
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
        <div className="flex flex-wrap items-center gap-2">
          {offersSessions ? (
            <SessionsMenu
              openCount={sessions.length}
              shown={sessionsShown}
              onShownChange={setSessionsShown}
              sessions={sessionList.sessions}
              loading={sessionList.loading}
              error={sessionList.error}
              onRetry={() => void sessionList.refresh()}
              selectedIds={filters.sessionId ?? []}
              onSelect={selectSession}
              onEnd={sessionList.end}
            />
          ) : null}
          <ViewSwitch view={view} available={views} onChange={setView} className={untilHydrated} />
          <Button id={NEW_TASK_BUTTON_ID} variant="outline" aria-keyshortcuts="N" onClick={() => setComposing(true)}>
            <Plus aria-hidden data-icon="inline-start" />
            New task
          </Button>
        </div>
      </header>

      <div className="border-b border-border px-4 py-2 sm:px-6">
        <TaskFilterBar
          filters={filters}
          onChange={setFilters}
          people={people}
          repositories={repositories}
          features={features}
          sessions={namedSessions}
          reviews={reviewsVisibleTo(role)}
        />
      </div>

      {error ? (
        <RefreshError error={error} onRetry={() => void refresh()} className="mx-4 mt-4 rounded-lg px-3 py-2 sm:mx-6" />
      ) : null}

      <div className={cn("min-h-0 flex-1 overflow-x-auto p-4 sm:p-6", grouping && "scroll-pt-18", untilHydrated)}>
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
          {view === "lanes" ? (
            <BoardLanes {...laneProps} renderLaneName={(entry) => <RepositoryLabel repository={entry} />} />
          ) : view === "sessions" ? (
            <BoardLanes {...laneProps} renderLaneName={(entry) => <SessionLaneName entry={entry} sessions={sessions} />} />
          ) : view === "features" ? (
            <FeatureLanes {...laneProps} tasks={tasks} note={grouping ? leftOutNote(visibleTasks, grouping) : null} filters={filters} />
          ) : (
            <div className="flex h-full gap-4">
              {taskStatuses.map((status) => (
                <Column key={status} header={headerOf(status)} cards={cardsOf(status)} />
              ))}
            </div>
          )}
          <DragOverlay>
            {activeTask ? (
              <div className="w-72 rotate-1 opacity-95">
                <TaskCard task={activeTask} onOpen={() => {}} showRepository={showRepository} showFeature={showFeature} showSession={showSession} dragging />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>

      {composing ? (
        <TaskComposer
          initialRepositoryId={shownRepositoryId}
          initialFeatureId={shownFeatureId}
          onCreate={(task, form) => addTask(task, true, form)}
          onClose={() => setComposing(false)}
        />
      ) : null}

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
