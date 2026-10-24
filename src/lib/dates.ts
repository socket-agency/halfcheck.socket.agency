import type { TaskStatus } from "@/db/schema";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight UTC of a calendar day, so `YYYY-MM-DD` compares by whole days regardless of zone. */
const dayStart = (date: Date): number =>
  Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());

function daysUntil(dueDate: string, today: Date): number {
  return Math.round((Date.parse(`${dueDate}T00:00:00Z`) - dayStart(today)) / DAY_MS);
}

/** "Today", "Tomorrow", "5d" or "3d overdue"; null without a date. */
export function formatDueDate(dueDate: string | null, today: Date = new Date()): string | null {
  if (!dueDate) return null;
  const days = daysUntil(dueDate, today);
  if (days < 0) return `${-days}d overdue`;
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return `${days}d`;
}

export function isOverdue(dueDate: string | null, status: TaskStatus, today: Date = new Date()): boolean {
  return dueDate !== null && status !== "done" && daysUntil(dueDate, today) < 0;
}

const dateFormatter = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });

/** "just now", "40m ago", "5h ago", "3d ago", then a short calendar date. */
export function formatRelativeTime(iso: string | Date, now: Date = new Date()): string {
  const then = typeof iso === "string" ? new Date(iso) : iso;
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return dateFormatter.format(then);
}

const longDateFormatter = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" });

export function formatDate(iso: string | Date): string {
  return longDateFormatter.format(typeof iso === "string" ? new Date(iso) : iso);
}
