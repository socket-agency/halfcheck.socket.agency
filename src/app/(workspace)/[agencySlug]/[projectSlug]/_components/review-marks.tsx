"use client";

import { Check } from "lucide-react";
import { reviewLabels, statusColors } from "@/lib/task-config";
import type { ReviewKind } from "@/lib/types";
import { cn } from "@/lib/utils";

const PASSED_COLOR = statusColors.done;
const PASSED_STYLE = { color: PASSED_COLOR, backgroundColor: `${PASSED_COLOR}26` };

const SIZES = {
  card: "h-6 gap-1 rounded px-1.5 text-[11px] font-medium [@media(hover:none)]:h-8 [@media(hover:none)]:px-2.5",
  dialog: "h-7 gap-1.5 rounded-md px-2.5 text-sm",
} as const;

function describeReviews(passed: readonly ReviewKind[], kinds: readonly ReviewKind[]): string {
  const owed = kinds.filter((kind) => !passed.includes(kind));
  return owed.length === 0
    ? "All reviews passed"
    : `Waiting for review: ${owed.map((kind) => reviewLabels[kind]).join(", ")}`;
}

export function ReviewChecks({
  kinds,
  passed,
  size,
  labelledBy,
  humanLabel,
  disabled = false,
  onToggleHuman,
}: {
  kinds: readonly ReviewKind[];
  passed: readonly ReviewKind[];
  size: keyof typeof SIZES;
  labelledBy?: string;
  humanLabel?: string;
  disabled?: boolean;
  onToggleHuman?: (passed: boolean) => void;
}) {
  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : "Reviews"}
      className={cn("flex min-w-0 flex-wrap items-center", size === "card" ? "gap-1" : "gap-1.5")}
    >
      {size === "card" ? <span className="sr-only">{describeReviews(passed, kinds)}</span> : null}
      {kinds.map((kind) => {
        const done = passed.includes(kind);
        const look = cn(
          "flex items-center border",
          SIZES[size],
          done ? "border-transparent" : "border-dashed border-muted-foreground/50 text-muted-foreground",
        );
        const mark = done ? <Check aria-hidden className={size === "card" ? "size-3" : "size-3.5"} /> : null;
        return kind === "human" && onToggleHuman ? (
          <button
            key={kind}
            type="button"
            aria-pressed={done}
            aria-label={humanLabel}
            disabled={disabled}
            onClick={(event) => {
              if (event.detail <= 1) onToggleHuman(!done);
            }}
            className={cn(
              look,
              "outline-none transition-[scale] hover:border-foreground/40 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:scale-[0.96] disabled:opacity-60 motion-reduce:transition-none",
              !done && "border-solid text-foreground",
            )}
            style={done ? PASSED_STYLE : undefined}
          >
            {mark}
            {reviewLabels[kind]}
          </button>
        ) : (
          <span key={kind} aria-hidden={size === "card"} className={look} style={done ? PASSED_STYLE : undefined}>
            {mark}
            {reviewLabels[kind]}
            <span className="sr-only">{done ? " passed" : " owed"}</span>
          </span>
        );
      })}
    </div>
  );
}
