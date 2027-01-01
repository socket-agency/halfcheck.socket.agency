"use client";

import { useId, useRef } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { boardViewHints, boardViewLabels, viewAfterKey, type BoardView } from "@/lib/board-view";
import { cn } from "@/lib/utils";

export function ViewSwitch({
  view,
  available,
  onChange,
  className,
}: {
  view: BoardView;
  available: readonly BoardView[];
  onChange: (view: BoardView) => void;
  className?: string;
}) {
  const id = useId();
  const buttons = useRef(new Map<BoardView, HTMLButtonElement>());

  function handleKeyDown(event: React.KeyboardEvent) {
    const next = viewAfterKey(event, view, available);
    if (!next) return;
    event.preventDefault();
    onChange(next);
    buttons.current.get(next)?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label="View of the board"
      onKeyDown={handleKeyDown}
      className={cn("flex shrink-0 rounded-lg border border-input p-0.5", className)}
    >
      {available.map((option) => (
        <Tooltip key={option}>
          <TooltipTrigger
            render={
              <button
                ref={(button) => {
                  if (button) buttons.current.set(option, button);
                  else buttons.current.delete(option);
                }}
                type="button"
                role="radio"
                aria-checked={option === view}
                aria-describedby={`${id}-${option}`}
                tabIndex={option === view ? 0 : -1}
                onClick={() => onChange(option)}
                className={cn(
                  "flex h-6.5 items-center rounded-md px-2.5 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11",
                  option === view && "bg-accent text-foreground",
                )}
              />
            }
          >
            {boardViewLabels[option]}
          </TooltipTrigger>
          <TooltipContent side="bottom">{boardViewHints[option]}</TooltipContent>
          <span id={`${id}-${option}`} hidden>
            {boardViewHints[option]}
          </span>
        </Tooltip>
      ))}
    </div>
  );
}
