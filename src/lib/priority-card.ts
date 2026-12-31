import { priorityEmphasis } from "@/lib/task-config";
import type { TaskPriority } from "@/lib/types";
import { cn } from "@/lib/utils";

export function priorityCardClasses(priority: TaskPriority): string {
  const emphasis = priorityEmphasis[priority];
  return cn(
    emphasis === "quiet" && "border-l-3",
    emphasis === "tinted" && "border-l-5",
    emphasis === "solid" &&
      "border-l-3 border-(--priority)/55 bg-[color-mix(in_srgb,var(--priority)_9%,var(--card))] hover:border-(--priority)/80",
    emphasis !== "quiet" &&
      "border-l-(--priority) hover:border-l-(--priority) has-[button:focus-visible]:border-l-(--priority)",
  );
}
