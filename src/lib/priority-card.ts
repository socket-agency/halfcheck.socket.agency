import { priorityEmphasis, type PriorityEmphasis } from "@/lib/task-config";
import type { TaskPriority } from "@/lib/types";

const emphasisCardClasses: Record<PriorityEmphasis, string> = {
  quiet: "",
  tinted: "border-(--priority)/40 hover:border-(--priority)/65",
  solid:
    "border-(--priority)/55 bg-[color-mix(in_srgb,var(--priority)_9%,var(--card))] hover:border-(--priority)/80",
};

export function priorityCardClasses(priority: TaskPriority): string {
  return emphasisCardClasses[priorityEmphasis[priority]];
}
