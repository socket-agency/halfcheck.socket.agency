import { reviewKinds, type ReviewKind, type TaskStatus } from "@/lib/types";

export const REVIEW_STATUS: TaskStatus = "in_review";

export interface ReviewedTask {
  status: TaskStatus;
  reviewsPassed: readonly ReviewKind[];
}

export function reviewsOwed(task: ReviewedTask): ReviewKind[] {
  if (task.status !== REVIEW_STATUS) return [];
  return reviewKinds.filter((kind) => !task.reviewsPassed.includes(kind));
}
