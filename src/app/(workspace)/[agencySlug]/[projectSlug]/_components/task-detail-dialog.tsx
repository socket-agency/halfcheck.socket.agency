"use client";

import { useId, useRef, useState } from "react";
import { ArrowRight, Bot, Calendar, Check, Link as LinkIcon, Loader2, Pencil, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { ConfirmRow } from "@/components/confirm-row";
import { PriorityBadge } from "@/components/priority-badge";
import { RefreshError } from "@/components/refresh-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Markdown } from "@/components/ui/markdown";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCurrentUser } from "@/components/user-provider";
import { useFocusNext } from "@/hooks/use-focus-next";
import { useLiveRefresh } from "@/hooks/use-live-refresh";
import { useTask } from "@/hooks/use-task";
import { useTaskHistory } from "@/hooks/use-task-history";
import { followServer, isUntouched, startDraft, type Draft } from "@/lib/draft";
import { taskPageUrl } from "@/lib/api-paths";
import { formatDate } from "@/lib/dates";
import { canChangeStatus, canDeleteAttachment, canDeleteTask, canEditTask, canManageFeatures } from "@/lib/permissions";
import { reviewsVisibleTo } from "@/lib/reviews";
import type { UpdateTaskInput } from "@/lib/schemas/task";
import { openSession } from "@/lib/session-view";
import { creatorLabels, nextStatus, statusColors, statusLabels, teamLabels } from "@/lib/task-config";
import { taskPriorities, taskStatuses, taskTeams, type Task, type TaskPriority, type TaskStatus, type TaskTeam } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DateField } from "./date-field";
import { DeployNoteInput } from "./deploy-note-input";
import { FeaturePicker } from "./feature-picker";
import { MemberPicker } from "./member-picker";
import { useProject } from "./project-provider";
import { RepositoryPicker } from "./repository-picker";
import { ReviewChecks } from "./review-marks";
import { SessionRow } from "./session-row";
import { TaskActivity } from "./task-activity";
import { TaskAttachments } from "./task-attachments";

export const NEW_TASK_BUTTON_ID = "new-task-button";

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[11px] font-medium text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

export function TaskDetailDialog({
  taskId,
  initialTask,
  justCreated,
  onClose,
  onChanged,
  onDeleted,
}: {
  taskId: string;
  initialTask: Task | null;
  justCreated: boolean;
  onClose: () => void;
  onChanged: (task: Task) => void;
  onDeleted: (taskId: string) => void;
}) {
  const user = useCurrentUser();
  const { scope, project, role, repositories, features, sessions } = useProject();
  const { task, session: loadedSession, error, follow: followTask, update, remove } = useTask(scope, taskId, initialTask, onChanged);
  const history = useTaskHistory(scope, taskId);
  useLiveRefresh(
    async (signal) => {
      const answers = await Promise.all([followTask(signal), history.follow(signal)]);
      if (answers.includes("missed")) return "missed";
      return answers.includes("changed") ? "changed" : "unchanged";
    },
    { shows: ({ projectId }) => projectId === project.id },
  );
  const id = useId();
  const contentRef = useRef<HTMLDivElement>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState<Draft>(() => startDraft(""));
  const [editingDescription, setEditingDescription] = useState(justCreated);
  const [descriptionDraft, setDescriptionDraft] = useState<Draft>(() => startDraft(""));
  const [saving, setSaving] = useState(false);
  const noteSave = useRef<Promise<boolean>>(Promise.resolve(true));
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const focusNext = useFocusNext();
  const [copied, setCopied] = useState(false);

  if (task && editingTitle) {
    const followed = followServer(titleDraft, task.title);
    if (followed !== titleDraft) setTitleDraft(followed);
  }
  if (task && editingDescription) {
    const followed = followServer(descriptionDraft, task.description ?? "");
    if (followed !== descriptionDraft) setDescriptionDraft(followed);
  }

  const canEdit = task ? canEditTask(role, user.id, task) : false;
  const canMove = canChangeStatus(role);
  const reading = loadedSession?.id === task?.sessionId ? loadedSession : null;
  const session = reading ?? openSession(task?.sessionId ?? null, sessions);
  const next = task && canMove ? nextStatus(task.status) : null;

  async function send(updates: UpdateTaskInput) {
    try {
      const updated = await update(updates);
      onChanged(updated);
      void history.events.refresh();
      return true;
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : "Could not save the change");
      return false;
    }
  }

  async function save(updates: UpdateTaskInput) {
    setSaving(true);
    await noteSave.current;
    const saved = await send(updates);
    setSaving(false);
    return saved;
  }

  function saveDeployNote(deployNote: string | null) {
    const saved = noteSave.current.then(() => send({ deployNote }));
    noteSave.current = saved;
    return saved;
  }

  async function saveTitle() {
    if (!task) return;
    const trimmed = titleDraft.text.trim();
    setEditingTitle(false);
    if (isUntouched(titleDraft)) return;
    if (trimmed && trimmed !== task.title) await save({ title: trimmed });
  }

  async function saveDescription(): Promise<boolean> {
    if (!task) return false;
    const value = descriptionDraft.text.trim() || null;
    if (!isUntouched(descriptionDraft) && value !== (task.description ?? null)) {
      if (!(await save({ description: value }))) return false;
    }
    setEditingDescription(false);
    return true;
  }

  async function closeKeepingTypedDescription() {
    const typed = task && editingDescription && !isUntouched(descriptionDraft);
    if (typed && !(await saveDescription())) return;
    onClose();
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      await remove();
      toast.success("Task deleted");
      onDeleted(taskId);
    } catch (failure) {
      toast.error(failure instanceof Error ? failure.message : "Could not delete the task");
      setDeleting(false);
    }
  }

  const findCard = () =>
    document.querySelector<HTMLElement>(`[data-open-task="${taskId}"]`) ?? document.getElementById(NEW_TASK_BUTTON_ID);

  const CreatorIcon = task?.createdVia === "agent" ? Bot : UserRound;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${taskPageUrl(scope, taskId)}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy the link");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && void closeKeepingTypedDescription()}>
      <DialogContent
        ref={contentRef}
        finalFocus={justCreated ? findCard : undefined}
        className="max-h-[calc(100dvh-2rem)] gap-0 overflow-hidden p-0 sm:max-w-2xl"
      >
        {!task ? (
          <div className="flex h-64 items-center justify-center">
            {error ? (
              <RefreshError error={error} className="flex-col bg-transparent" />
            ) : (
              <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
                Loading task…
              </p>
            )}
            <DialogTitle className="sr-only">Task</DialogTitle>
          </div>
        ) : (
          <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
            {error ? (
              <RefreshError error={error} className="border-b border-border px-5 py-2 pr-12" />
            ) : null}
            <DialogHeader className="border-b border-border p-5 pr-12 text-left">
              {editingTitle ? (
                <div>
                  <label htmlFor={`${id}-title`} className="sr-only">
                    Title
                  </label>
                  <Input
                    id={`${id}-title`}
                    autoFocus
                    value={titleDraft.text}
                    maxLength={500}
                    onChange={(event) => setTitleDraft({ ...titleDraft, text: event.target.value })}
                    onBlur={() => void saveTitle()}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void saveTitle();
                      if (event.key === "Escape") {
                        event.stopPropagation();
                        setEditingTitle(false);
                      }
                    }}
                    className="h-10 text-lg font-semibold"
                  />
                </div>
              ) : (
                <DialogTitle className="text-lg leading-snug font-semibold">
                  {canEdit ? (
                    <button
                      type="button"
                      onClick={() => {
                        setTitleDraft(startDraft(task.title));
                        setEditingTitle(true);
                      }}
                      className="group/title -mx-1 inline-flex max-w-full items-start gap-2 rounded-md px-1 text-left outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <span className="min-w-0">{task.title}</span>
                      <Pencil aria-hidden className="mt-1.5 size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover/title:opacity-100 group-focus-visible/title:opacity-100" />
                      <span className="sr-only">(edit title)</span>
                    </button>
                  ) : (
                    task.title
                  )}
                </DialogTitle>
              )}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <DialogDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  Created {formatDate(task.createdAt)}
                  {task.createdVia ? (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-medium",
                        task.createdVia === "agent"
                          ? "border-[#A78BFA]/40 bg-[#A78BFA]/10 text-[#C4B5FD]"
                          : "border-border bg-accent text-foreground",
                      )}
                    >
                      <CreatorIcon aria-hidden className="size-3.5" />
                      {creatorLabels[task.createdVia]}
                    </span>
                  ) : null}
                </DialogDescription>
                <Button variant="ghost" size="xs" onClick={() => void copyLink()} className="text-muted-foreground">
                  {copied ? <Check aria-hidden data-icon="inline-start" /> : <LinkIcon aria-hidden data-icon="inline-start" />}
                  {copied ? "Link copied" : "Copy link"}
                </Button>
              </div>
            </DialogHeader>

            <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-b border-border px-5 py-3">
              <Field id={`${id}-status`} label="Status">
                {canMove ? (
                  <div className="flex">
                    <Select value={task.status} onValueChange={(value) => void save({ status: value as TaskStatus })} disabled={saving}>
                      <SelectTrigger id={`${id}-status`} size="sm" className={cn(next && "rounded-r-none border-r-0")}>
                        <SelectValue>
                          {(value: TaskStatus) => (
                            <>
                              <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: statusColors[value] }} />
                              {statusLabels[value]}
                            </>
                          )}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent align="start">
                        {taskStatuses.map((status) => (
                          <SelectItem key={status} value={status}>
                            {statusLabels[status]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {next ? (
                      <Button
                        size="sm"
                        aria-label={`Move to ${statusLabels[next]}`}
                        onClick={() => void save({ status: next })}
                        disabled={saving}
                        className="rounded-l-none hover:bg-primary/90"
                      >
                        <ArrowRight aria-hidden data-icon="inline-start" />
                        {statusLabels[next]}
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <span id={`${id}-status`} className="flex h-7 items-center gap-1.5 text-sm">
                    <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: statusColors[task.status] }} />
                    {statusLabels[task.status]}
                  </span>
                )}
              </Field>

              <Field id={`${id}-priority`} label="Priority">
                {canEdit ? (
                  <Select value={task.priority} onValueChange={(value) => void save({ priority: value as TaskPriority })} disabled={saving}>
                    <SelectTrigger id={`${id}-priority`} size="sm">
                      <SelectValue>{(value: TaskPriority) => <PriorityBadge priority={value} />}</SelectValue>
                    </SelectTrigger>
                    <SelectContent align="start">
                      {taskPriorities.map((priority) => (
                        <SelectItem key={priority} value={priority}>
                          <PriorityBadge priority={priority} />
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <span id={`${id}-priority`} className="flex h-7 items-center"><PriorityBadge priority={task.priority} /></span>
                )}
              </Field>

              <Field id={`${id}-team`} label="Team">
                {canEdit ? (
                  <Select value={task.team} onValueChange={(value) => void save({ team: value as TaskTeam })} disabled={saving}>
                    <SelectTrigger id={`${id}-team`} size="sm">
                      <SelectValue>{(value: TaskTeam) => teamLabels[value]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent align="start">
                      {taskTeams.map((team) => (
                        <SelectItem key={team} value={team}>
                          {teamLabels[team]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <span id={`${id}-team`} className="flex h-7 items-center text-sm">{teamLabels[task.team]}</span>
                )}
              </Field>

              <Field id={`${id}-assignee`} label="Assignee">
                <MemberPicker id={`${id}-assignee`} value={task.assignedTo} onChange={(userId) => void save({ assignedTo: userId })} disabled={!canEdit || saving} />
              </Field>

              <Field id={`${id}-reviewer`} label="Reviewer">
                <MemberPicker id={`${id}-reviewer`} value={task.reviewerId} onChange={(userId) => void save({ reviewerId: userId })} disabled={!canEdit || saving} placeholder="No reviewer" />
              </Field>

              {repositories.length > 0 ? (
                <Field id={`${id}-repository`} label="Repository">
                  <RepositoryPicker
                    id={`${id}-repository`}
                    value={task.repositoryId}
                    onChange={(repositoryId) => void save({ repositoryId })}
                    disabled={!canEdit || saving}
                  />
                </Field>
              ) : null}

              {canManageFeatures(role) || features.some((feature) => !feature.finished || feature.id === task.featureId) ? (
                <Field id={`${id}-feature`} label="Feature">
                  <FeaturePicker
                    id={`${id}-feature`}
                    value={task.featureId}
                    onChange={(featureId) => save({ featureId })}
                    disabled={!canEdit || saving}
                  />
                </Field>
              ) : null}

              {session ? <SessionRow session={session} /> : null}

              <div className="flex flex-col gap-1">
                <span className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                  <Calendar aria-hidden className="size-3" />
                  Due
                </span>
                {canEdit ? (
                  <DateField label="Due date" value={task.dueDate} onChange={(iso) => void save({ dueDate: iso })} disabled={saving} />
                ) : (
                  <span className="flex h-7 items-center text-sm tabular-nums">{task.dueDate ?? "No date"}</span>
                )}
              </div>

              {task.status === "in_review" ? (
                <div className="flex min-w-0 basis-full flex-col gap-1">
                  <span id={`${id}-reviews`} className="text-[11px] font-medium text-muted-foreground">
                    Reviews
                  </span>
                  <ReviewChecks
                    size="dialog"
                    labelledBy={`${id}-reviews`}
                    kinds={reviewsVisibleTo(role)}
                    passed={task.reviewsPassed}
                    disabled={saving}
                    onToggleHuman={canMove ? (passed) => void save({ reviews: { human: passed } }) : undefined}
                  />
                  <p className="text-xs text-muted-foreground">
                    {canMove
                      ? "Click Human when you have checked the work yourself; the button on the card does the same. Opus and Fable are marked by the AI reviewers through MCP; an agent also marks Human when you tell it that you validated the work. A review with a dashed outline is still owed, and the \"Review owed\" filter on the board finds it. Moving the task back to work clears all three."
                      : "A dashed outline means that the review is still owed."}
                  </p>
                </div>
              ) : null}

              {task.status === "to_deploy" && (canMove || task.deployNote) ? (
                <div className="min-w-0 basis-full">
                  <Field id={`${id}-deploy-note`} label="Why it is not live yet">
                    {canMove ? (
                      <DeployNoteInput id={`${id}-deploy-note`} note={task.deployNote} onSave={saveDeployNote} />
                    ) : (
                      <span id={`${id}-deploy-note`} className="text-sm">{task.deployNote}</span>
                    )}
                  </Field>
                </div>
              ) : null}
            </div>

            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-4">
              <section aria-labelledby={`${id}-description-heading`}>
                <h3 id={`${id}-description-heading`} className="mb-2 text-sm font-medium">
                  Description
                </h3>
                {editingDescription ? (
                  <div className="space-y-2">
                    <label htmlFor={`${id}-description`} className="sr-only">
                      Description
                    </label>
                    <Textarea
                      id={`${id}-description`}
                      autoFocus
                      value={descriptionDraft.text}
                      maxLength={10_000}
                      rows={6}
                      onChange={(event) => setDescriptionDraft({ ...descriptionDraft, text: event.target.value })}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void saveDescription();
                        if (event.key === "Escape") {
                          event.stopPropagation();
                          setEditingDescription(false);
                        }
                      }}
                      placeholder="What is this about? Markdown works."
                    />
                    <div className="flex items-center gap-2">
                      <Button size="sm" onClick={() => void saveDescription()} disabled={saving} className="hover:bg-primary/90">
                        {saving ? "Saving…" : "Save"}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingDescription(false)} disabled={saving}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : task.description ? (
                  <div className="group/desc relative">
                    <Markdown className="text-sm leading-relaxed">{task.description}</Markdown>
                    {canEdit ? (
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => {
                          setDescriptionDraft(startDraft(task.description ?? ""));
                          setEditingDescription(true);
                        }}
                        className="mt-2 text-muted-foreground"
                      >
                        <Pencil aria-hidden data-icon="inline-start" />
                        Edit
                      </Button>
                    ) : null}
                  </div>
                ) : canEdit ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setDescriptionDraft(startDraft(""));
                      setEditingDescription(true);
                    }}
                  >
                    <Pencil aria-hidden data-icon="inline-start" />
                    Add a description
                  </Button>
                ) : (
                  <p className="text-sm text-muted-foreground">No description.</p>
                )}
              </section>

              <TaskAttachments
                taskId={taskId}
                files={history.files}
                pasteTarget={contentRef}
                canDelete={(attachment) => attachment.uploadedBy === user.id || canDeleteAttachment(role, user.id, task)}
              />

              <TaskActivity
                events={history.events}
                comments={history.comments}
                session={session}
                reading={reading}
              />
            </div>

            {canDeleteTask(role) ? (
              <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
                {confirmingDelete ? (
                  <ConfirmRow
                    question="Delete this task? Its history is kept."
                    confirmLabel="Delete"
                    keepLabel="Keep it"
                    busy={deleting}
                    className="justify-end"
                    questionClassName="text-xs text-muted-foreground"
                    onConfirm={() => void handleDelete()}
                    onKeep={() => {
                      setConfirmingDelete(false);
                      focusNext(`${id}-delete`);
                    }}
                  />
                ) : (
                  <Button id={`${id}-delete`} size="sm" variant="ghost" onClick={() => setConfirmingDelete(true)} className="text-muted-foreground hover:text-primary">
                    <Trash2 aria-hidden data-icon="inline-start" />
                    Delete task
                  </Button>
                )}
              </div>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
