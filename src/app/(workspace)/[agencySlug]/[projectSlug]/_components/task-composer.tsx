"use client";

import { useId, useRef, useState } from "react";
import { PriorityBadge } from "@/components/priority-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { openFeatureId, openFeatures } from "@/lib/feature-view";
import { canCreateInColumn, canManageFeatures } from "@/lib/permissions";
import { projectRepositoryId } from "@/lib/repository-view";
import { statusColors, statusLabels } from "@/lib/task-config";
import { taskPriorities, taskStatuses, type TaskPriority, type TaskStatus } from "@/lib/types";
import type { UnfinishedName } from "./feature-name-field";
import { FeaturePicker } from "./feature-picker";
import { useProject } from "./project-provider";
import { RepositoryPicker } from "./repository-picker";
import { NEW_TASK_BUTTON_ID } from "./task-detail-dialog";

const CHIP = "data-[size=sm]:rounded-full pointer-coarse:data-[size=sm]:h-10 pointer-coarse:px-3.5";

export interface ComposedTask {
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  repositoryId: string | null;
  featureId: string | null;
}

function StatusLabel({ status }: { status: TaskStatus }) {
  return (
    <>
      <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: statusColors[status] }} />
      {statusLabels[status]}
    </>
  );
}

export function TaskComposer({
  initialRepositoryId,
  initialFeatureId,
  onCreate,
  onClose,
}: {
  initialRepositoryId: string | null;
  initialFeatureId: string | null;
  onCreate: (task: ComposedTask, form: HTMLElement | null) => Promise<boolean>;
  onClose: () => void;
}) {
  const id = useId();
  const { role, repositories, features } = useProject();
  const columns = taskStatuses.filter((column) => canCreateInColumn(role, column));
  const titleRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const unfinishedFeatureName = useRef<UnfinishedName>(null);
  const dismissed = useRef(false);
  const created = useRef(false);
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<TaskStatus>("backlog");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [chosenRepositoryId, setRepositoryId] = useState(initialRepositoryId);
  const [chosenFeatureId, setFeatureId] = useState(initialFeatureId);
  const repositoryId = projectRepositoryId(chosenRepositoryId, repositories);
  const featureId = openFeatureId(chosenFeatureId, features);
  const [titleMissing, setTitleMissing] = useState(false);
  const [creating, setCreating] = useState(false);

  function dismiss() {
    dismissed.current = true;
    onClose();
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setTitleMissing(true);
      titleRef.current?.focus();
      return;
    }
    if (unfinishedFeatureName.current) {
      unfinishedFeatureName.current.askToFinish();
      return;
    }
    setCreating(true);
    created.current = await onCreate({ title: trimmed, status, priority, repositoryId, featureId }, formRef.current);
    if (dismissed.current) return;
    if (created.current) {
      onClose();
      return;
    }
    setCreating(false);
    titleRef.current?.focus();
  }

  function submitFromAnyField(event: React.KeyboardEvent<HTMLFormElement>) {
    const target = event.target as Element;
    const isForThisForm = event.currentTarget.contains(target) && target.closest("[data-own-enter]") === null;
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || !isForThisForm) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.requestSubmit();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && dismiss()}>
      <DialogContent
        showCloseButton={false}
        initialFocus={titleRef}
        finalFocus={() => (created.current ? false : document.getElementById(NEW_TASK_BUTTON_ID))}
        className="max-sm:top-4 max-sm:translate-y-0 sm:max-w-xl"
      >
        <form ref={formRef} noValidate onSubmit={(event) => void handleSubmit(event)} onKeyDownCapture={submitFromAnyField} className="flex flex-col gap-4">
          <div>
            <DialogTitle className="mb-1 px-2 text-xs font-medium text-muted-foreground">New task</DialogTitle>
            <label htmlFor={`${id}-title`} className="sr-only">
              Task title
            </label>
            <Input
              ref={titleRef}
              id={`${id}-title`}
              autoComplete="off"
              value={title}
              maxLength={500}
              readOnly={creating}
              aria-invalid={titleMissing || undefined}
              aria-describedby={titleMissing ? `${id}-title-missing` : `${id}-hint`}
              placeholder="What needs doing?"
              onChange={(event) => {
                setTitle(event.target.value);
                setTitleMissing(false);
              }}
              className="h-11 border-transparent px-2 text-lg font-semibold placeholder:font-normal md:text-lg dark:bg-transparent"
            />
            {titleMissing ? (
              <p id={`${id}-title-missing`} role="alert" className="mt-1 px-2 text-xs text-primary">
                Write a title first.
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {columns.length > 1 ? (
              <div>
                <label htmlFor={`${id}-status`} className="sr-only">
                  Status
                </label>
                <Select value={status} onValueChange={(value) => setStatus(value as TaskStatus)} disabled={creating}>
                  <SelectTrigger id={`${id}-status`} size="sm" className={CHIP}>
                    <SelectValue>{(value: TaskStatus) => <StatusLabel status={value} />}</SelectValue>
                  </SelectTrigger>
                  <SelectContent align="start">
                    {columns.map((option) => (
                      <SelectItem key={option} value={option}>
                        {statusLabels[option]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <span className="flex h-7 items-center gap-1.5 rounded-full border border-border px-2.5 text-sm text-muted-foreground pointer-coarse:h-10 pointer-coarse:px-3.5">
                <span className="sr-only">Status: </span>
                <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: statusColors.backlog }} />
                <span>{statusLabels.backlog}</span>
              </span>
            )}

            <div>
              <label htmlFor={`${id}-priority`} className="sr-only">
                Priority
              </label>
              <Select value={priority} onValueChange={(value) => setPriority(value as TaskPriority)} disabled={creating}>
                <SelectTrigger id={`${id}-priority`} size="sm" className={CHIP}>
                  <SelectValue>{(value: TaskPriority) => <PriorityBadge priority={value} />}</SelectValue>
                </SelectTrigger>
                <SelectContent align="start">
                  {taskPriorities.map((option) => (
                    <SelectItem key={option} value={option}>
                      <PriorityBadge priority={option} />
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {repositories.length > 0 ? (
              <div className="min-w-0">
                <label htmlFor={`${id}-repository`} className="sr-only">
                  Repository
                </label>
                <RepositoryPicker id={`${id}-repository`} value={repositoryId} onChange={setRepositoryId} disabled={creating} className={CHIP} />
              </div>
            ) : null}

            {canManageFeatures(role) || openFeatures(features).length > 0 ? (
              <div className="min-w-0">
                <label htmlFor={`${id}-feature`} className="sr-only">
                  Feature
                </label>
                <FeaturePicker
                  id={`${id}-feature`}
                  value={featureId}
                  onChange={setFeatureId}
                  disabled={creating}
                  unfinishedName={unfinishedFeatureName}
                  className={CHIP}
                />
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p id={`${id}-hint`} className="px-2 text-xs text-muted-foreground">
              Enter to create. On the board, press N to open this.
            </p>
            <div className="ml-auto flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={dismiss} disabled={creating} className="pointer-coarse:h-10">
                Cancel
              </Button>
              <Button type="submit" disabled={creating} className="hover:bg-primary/90 pointer-coarse:h-10">
                {creating ? "Creating…" : "Create"}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
