import { seesSessions, type EffectiveRole } from "@/lib/permissions";
import { NO_SESSION, type TaskFilters } from "@/lib/schemas/task";
import { reviewKinds, type ReviewKind, type TaskCreator, type TaskStatus } from "@/lib/types";

export const REVIEW_STATUS: TaskStatus = "in_review";

export interface ReviewedTask {
  status: TaskStatus;
  reviewsPassed: readonly ReviewKind[];
}

export function reviewsOwed(task: ReviewedTask): ReviewKind[] {
  if (task.status !== REVIEW_STATUS) return [];
  return reviewKinds.filter((kind) => !task.reviewsPassed.includes(kind));
}

export function withHumanReview<T extends { reviewsPassed: readonly ReviewKind[] }>(task: T, passed: boolean): T {
  const others = task.reviewsPassed.filter((kind) => kind !== "human");
  return { ...task, reviewsPassed: passed ? ["human", ...others] : others };
}

export type ReviewSetter = "person" | "agent";

const REVIEWS_BY_SETTER: Record<ReviewSetter, readonly ReviewKind[]> = {
  person: ["human"],
  agent: reviewKinds,
};

export function reviewsSetBy(setter: ReviewSetter | undefined): readonly ReviewKind[] {
  return setter ? REVIEWS_BY_SETTER[setter] : [];
}

export function reviewsVisibleTo(role: EffectiveRole | null | undefined): readonly ReviewKind[] {
  return role && role !== "client" ? reviewKinds : REVIEWS_BY_SETTER.person;
}

export function seesTaskCreator(role: EffectiveRole | null | undefined): boolean {
  return reviewsVisibleTo(role).length === reviewKinds.length;
}

export function taskAsSeenBy<T extends { reviewsPassed: readonly ReviewKind[]; createdVia?: TaskCreator | null; sessionId?: string | null; sessionSince?: Date | null }>(
  role: EffectiveRole | null | undefined,
  task: T,
): T {
  const visible = reviewsVisibleTo(role);
  if (visible.length === reviewKinds.length) return task;
  return {
    ...task,
    reviewsPassed: task.reviewsPassed.filter((kind) => visible.includes(kind)),
    ...("createdVia" in task ? { createdVia: null } : {}),
    ...("sessionId" in task ? { sessionId: null } : {}),
    ...("sessionSince" in task ? { sessionSince: null } : {}),
  };
}

export function commentAsSeenBy<C extends { createdVia: TaskCreator | null; seq: number | null }>(role: EffectiveRole | null | undefined, comment: C): C {
  return seesTaskCreator(role) ? comment : { ...comment, createdVia: null, seq: null };
}

export function filtersAsSeenBy(role: EffectiveRole | null | undefined, filters: TaskFilters): TaskFilters | null {
  const visible = reviewsVisibleTo(role);
  const reviewOwed = filters.reviewOwed?.filter((kind) => visible.includes(kind));
  if (filters.reviewOwed?.length && !reviewOwed?.length) return null;
  if (seesSessions(role)) return { ...filters, reviewOwed };
  if (filters.sessionId?.length && !filters.sessionId.includes(NO_SESSION)) return null;
  return { ...filters, reviewOwed, sessionId: undefined };
}

export function isEventVisibleTo(
  role: EffectiveRole | null | undefined,
  event: { type: string; newValue: unknown },
): boolean {
  if (event.type === "session_changed") return seesSessions(role);
  if (event.type !== "review_changed") return true;
  const review = (event.newValue as { review?: ReviewKind } | null)?.review;
  return review !== undefined && reviewsVisibleTo(role).includes(review);
}

export function eventsAsSeenBy<E extends { type: string; newValue: unknown; metadata: unknown }>(
  role: EffectiveRole | null | undefined,
  events: E[],
): E[] {
  const seesChannel = reviewsVisibleTo(role).length === reviewKinds.length;
  return events
    .filter((event) => isEventVisibleTo(role, event))
    .map((event) => {
      if (seesChannel || event.type !== "review_changed" || !event.metadata) return event;
      const rest = Object.entries(event.metadata as Record<string, unknown>).filter(([key]) => key !== "via");
      return { ...event, metadata: rest.length ? Object.fromEntries(rest) : null };
    });
}
