import type { EffectiveRole } from "@/lib/permissions";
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

export function withVisibleReviews<T extends { reviewsPassed: readonly ReviewKind[]; createdVia?: TaskCreator | null }>(
  role: EffectiveRole | null | undefined,
  task: T,
): T {
  const visible = reviewsVisibleTo(role);
  if (visible.length === reviewKinds.length) return task;
  return {
    ...task,
    reviewsPassed: task.reviewsPassed.filter((kind) => visible.includes(kind)),
    ...("createdVia" in task ? { createdVia: null } : {}),
  };
}

export function visibleReviewFilter(
  role: EffectiveRole | null | undefined,
  named: readonly ReviewKind[] | undefined,
): { reviewOwed: ReviewKind[] | undefined; matchesNothing: boolean } {
  if (!named?.length) return { reviewOwed: undefined, matchesNothing: false };
  const visible = reviewsVisibleTo(role);
  const reviewOwed = named.filter((kind) => visible.includes(kind));
  return { reviewOwed, matchesNothing: reviewOwed.length === 0 };
}

export function isReviewEventVisibleTo(
  role: EffectiveRole | null | undefined,
  event: { type: string; newValue: unknown },
): boolean {
  if (event.type !== "review_changed") return true;
  const review = (event.newValue as { review?: ReviewKind } | null)?.review;
  return review !== undefined && reviewsVisibleTo(role).includes(review);
}

export function reviewEventsVisibleTo<E extends { type: string; newValue: unknown; metadata: unknown }>(
  role: EffectiveRole | null | undefined,
  events: E[],
): E[] {
  const seesChannel = reviewsVisibleTo(role).length === reviewKinds.length;
  return events
    .filter((event) => isReviewEventVisibleTo(role, event))
    .map((event) => {
      if (seesChannel || event.type !== "review_changed" || !event.metadata) return event;
      const rest = Object.entries(event.metadata as Record<string, unknown>).filter(([key]) => key !== "via");
      return { ...event, metadata: rest.length ? Object.fromEntries(rest) : null };
    });
}
