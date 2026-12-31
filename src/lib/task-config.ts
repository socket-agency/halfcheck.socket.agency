import { taskStatuses, type ReviewKind, type TaskCreator, type TaskStatus, type TaskPriority, type TaskTeam } from "@/lib/types";

export const statusLabels: Record<TaskStatus, string> = {
  backlog: "Backlog",
  todo: "To Do",
  in_progress: "In Progress",
  in_review: "In Review",
  to_deploy: "To Deploy",
  done: "Done",
};

export const statusColors: Record<TaskStatus, string> = {
  backlog: "#55555F",
  todo: "#9494A0",
  in_progress: "#3B82F6",
  in_review: "#F0A868",
  to_deploy: "#A78BFA",
  done: "#34D399",
};

export const reviewLabels: Record<ReviewKind, string> = {
  human: "Human",
  opus: "Opus",
  fable: "Fable",
};

export const creatorLabels: Record<TaskCreator, string> = {
  person: "by a person",
  agent: "by an AI agent",
};

export const priorityLabels: Record<TaskPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  urgent: "Urgent",
};

export const priorityColors: Record<TaskPriority, string> = {
  low: "#55555F",
  medium: "#9494A0",
  high: "#FF8A1F",
  urgent: "#FF4444",
};

export type PriorityEmphasis = "quiet" | "tinted" | "solid";

export const priorityEmphasis: Record<TaskPriority, PriorityEmphasis> = {
  low: "quiet",
  medium: "quiet",
  high: "tinted",
  urgent: "solid",
};

export const teamLabels: Record<TaskTeam, string> = {
  agency: "Agency",
  client: "Client",
};

export const teamColors: Record<TaskTeam, string> = {
  agency: "#D4453A",
  client: "#F0A868",
};

export function nextStatus(status: TaskStatus): TaskStatus | null {
  return taskStatuses[taskStatuses.indexOf(status) + 1] ?? null;
}
