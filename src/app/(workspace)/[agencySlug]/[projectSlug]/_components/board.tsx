"use client";

import { useId, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTasks } from "@/hooks/use-tasks";
import { taskPageUrl } from "@/lib/api-paths";
import { taskStatuses, type Task, type TaskStatus } from "@/lib/types";
import { Column } from "./column";
import { useProject } from "./project-provider";
import { TaskDetailDialog } from "./task-detail-dialog";

/** The task id named by the current URL, if the board is showing one. */
function selectedFromPath(pathname: string): string | null {
  const match = /\/tasks\/([^/]+)\/?$/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

export function ProjectBoard({ initialTasks, initialTaskId = null }: { initialTasks: Task[]; initialTaskId?: string | null }) {
  const { scope, project } = useProject();
  const { tasks, error, refresh, createTask, replaceTask, removeTask } = useTasks(scope, initialTasks);
  const pathname = usePathname();
  const selectedTaskId = selectedFromPath(pathname) ?? initialTaskId;
  const quickAddId = useId();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [creating, setCreating] = useState(false);

  const byStatus = useMemo(() => {
    const groups = new Map<TaskStatus, Task[]>(taskStatuses.map((status) => [status, []]));
    for (const task of tasks) groups.get(task.status)?.push(task);
    for (const list of groups.values()) list.sort((a, b) => a.position - b.position);
    return groups;
  }, [tasks]);

  function openTask(taskId: string | null) {
    window.history.pushState(null, "", taskPageUrl(scope, taskId));
  }

  async function handleQuickAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    setCreating(true);
    try {
      const task = await createTask({ title: trimmed });
      setTitle("");
      setAdding(false);
      toast.success("Task added", { action: { label: "Open", onClick: () => openTask(task.id) } });
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : "Could not add the task");
    } finally {
      setCreating(false);
    }
  }

  const selectedTask = selectedTaskId ? (tasks.find((task) => task.id === selectedTaskId) ?? null) : null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="truncate text-lg font-semibold">{project.name}</h1>
          <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs tabular-nums text-muted-foreground">
            {tasks.length} {tasks.length === 1 ? "task" : "tasks"}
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
            <Button type="button" variant="ghost" onClick={() => { setAdding(false); setTitle(""); }} disabled={creating}>
              Cancel
            </Button>
          </form>
        ) : (
          <Button variant="outline" onClick={() => setAdding(true)}>
            <Plus aria-hidden data-icon="inline-start" />
            New task
          </Button>
        )}
      </header>

      {error ? (
        <div role="alert" className="mx-4 mt-4 flex items-center justify-between gap-3 rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary sm:mx-6">
          <span>{error}</span>
          <Button size="sm" variant="ghost" onClick={() => void refresh()}>
            <RefreshCw aria-hidden data-icon="inline-start" />
            Retry
          </Button>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-x-auto p-4 sm:p-6">
        <div className="flex h-full gap-4">
          {taskStatuses.map((status) => (
            <Column key={status} status={status} tasks={byStatus.get(status) ?? []} onOpen={openTask} />
          ))}
        </div>
      </div>

      {selectedTaskId ? (
        <TaskDetailDialog
          key={selectedTaskId}
          taskId={selectedTaskId}
          initialTask={selectedTask}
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
