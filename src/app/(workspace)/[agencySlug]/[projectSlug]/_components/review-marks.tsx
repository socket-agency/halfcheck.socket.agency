"use client";

import { Check } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { reviewLabels, statusColors } from "@/lib/task-config";
import { reviewKinds, type ReviewKind } from "@/lib/types";
import { cn } from "@/lib/utils";

const PASSED_COLOR = statusColors.done;

export function describeReviews(passed: readonly ReviewKind[]): string {
  const owed = reviewKinds.filter((kind) => !passed.includes(kind));
  return owed.length === 0
    ? "All reviews passed"
    : `Waiting for review: ${owed.map((kind) => reviewLabels[kind]).join(", ")}`;
}

export function ReviewMarks({ passed }: { passed: readonly ReviewKind[] }) {
  const summary = describeReviews(passed);
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex shrink-0 items-center gap-0.5" />}>
        <span className="sr-only">{summary}</span>
        {reviewKinds.map((kind) => {
          const done = passed.includes(kind);
          return (
            <span
              key={kind}
              aria-hidden
              className={cn(
                "flex size-4.5 items-center justify-center rounded text-[10px] font-semibold",
                !done && "border border-dashed border-muted-foreground/50 text-muted-foreground",
              )}
              style={done ? { color: PASSED_COLOR, backgroundColor: `${PASSED_COLOR}26` } : undefined}
            >
              {reviewLabels[kind][0]}
            </span>
          );
        })}
      </TooltipTrigger>
      <TooltipContent>{summary}</TooltipContent>
    </Tooltip>
  );
}

export function ReviewToggles({
  labelledBy,
  passed,
  disabled,
  onToggle,
}: {
  labelledBy: string;
  passed: readonly ReviewKind[];
  disabled: boolean;
  onToggle?: (kind: ReviewKind, passed: boolean) => void;
}) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="flex flex-wrap items-center gap-1.5">
      {reviewKinds.map((kind) => {
        const done = passed.includes(kind);
        const look = cn(
          "flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-sm",
          done ? "border-transparent" : "border-dashed border-muted-foreground/50 text-muted-foreground",
        );
        const style = done ? { color: PASSED_COLOR, backgroundColor: `${PASSED_COLOR}26` } : undefined;
        const mark = done ? <Check aria-hidden className="size-3.5" /> : null;
        return onToggle ? (
          <button
            key={kind}
            type="button"
            aria-pressed={done}
            disabled={disabled}
            onClick={() => onToggle(kind, !done)}
            className={cn(
              look,
              "outline-none transition-[scale] hover:border-foreground/40 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.96] disabled:opacity-60 motion-reduce:transition-none",
            )}
            style={style}
          >
            {mark}
            {reviewLabels[kind]}
          </button>
        ) : (
          <span key={kind} className={look} style={style}>
            {mark}
            {reviewLabels[kind]}
            <span className="sr-only">{done ? " passed" : " owed"}</span>
          </span>
        );
      })}
    </div>
  );
}
