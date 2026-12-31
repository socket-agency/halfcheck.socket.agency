import { ChevronUp, ChevronsUp, type LucideIcon } from "lucide-react";
import { priorityColors, priorityEmphasis, priorityLabels, type PriorityEmphasis } from "@/lib/task-config";
import type { TaskPriority } from "@/lib/types";
import { cn } from "@/lib/utils";

const TINT_ALPHA = "1a";
const RAISED_TINT_ALPHA = "29";

const emphasisIcons: Record<PriorityEmphasis, LucideIcon | null> = {
  quiet: null,
  tinted: ChevronUp,
  solid: ChevronsUp,
};

export function PriorityBadge({ priority, className }: { priority: TaskPriority; className?: string }) {
  const emphasis = priorityEmphasis[priority];
  const color = priorityColors[priority];
  const Icon = emphasisIcons[emphasis];
  const solid = emphasis === "solid";

  return (
    <span
      data-priority={priority}
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium",
        Icon && "pl-1",
        solid && "font-semibold text-background",
        className,
      )}
      style={
        solid
          ? { backgroundColor: color }
          : { color, backgroundColor: `${color}${emphasis === "tinted" ? RAISED_TINT_ALPHA : TINT_ALPHA}` }
      }
    >
      {Icon ? <Icon aria-hidden className="size-3" strokeWidth={2.5} /> : null}
      {priorityLabels[priority]}
    </span>
  );
}
