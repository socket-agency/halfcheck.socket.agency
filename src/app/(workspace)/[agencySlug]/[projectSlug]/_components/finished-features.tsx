"use client";

import { useId, useState } from "react";
import { ChevronRight } from "lucide-react";
import { ConfirmRow, DIMMED_WHILE_BUSY } from "@/components/confirm-row";
import { FeatureLabel } from "@/components/feature-tag";
import { Button } from "@/components/ui/button";
import { featureRemovalText, type FeatureEntry } from "@/lib/feature-view";
import { cn } from "@/lib/utils";

const ACTION_CLASSES = cn("text-muted-foreground pointer-coarse:h-11", DIMMED_WHILE_BUSY);

export interface FinishedFeatureActions {
  busy: boolean;
  removingId: string | null;
  reopenId: (featureId: string) => string;
  removeId: (featureId: string) => string;
  onReopen: (feature: FeatureEntry) => void;
  onAskRemoval: (feature: FeatureEntry) => void;
  onRemove: (feature: FeatureEntry) => void;
  onKeep: (feature: FeatureEntry) => void;
}

export function FinishedFeatures({
  toggleId,
  features,
  taskCount,
  note,
  actions,
}: {
  toggleId: string;
  features: FeatureEntry[];
  taskCount: (featureId: string) => number;
  note: string | null;
  actions: FinishedFeatureActions | null;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-2">
        <h2>
          <button
            id={toggleId}
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen(!open)}
            className="flex h-8 items-center gap-2 rounded-md px-2 text-sm font-medium text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11"
          >
            <ChevronRight
              aria-hidden
              className={cn("size-4 shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-90")}
            />
            Finished ({features.length})
          </button>
        </h2>
        {note ? <p className="px-2 text-sm text-muted-foreground">{note}</p> : null}
      </div>
      <div id={listId} hidden={!open} className="mt-2 space-y-2">
        <p className="px-2 text-sm text-muted-foreground">
          A finished feature keeps its tasks, but no other task can be added to it
          {actions ? " until you reopen it." : "."}
        </p>
        <ul aria-label="Finished features" aria-busy={actions?.busy} className="divide-y divide-border rounded-xl border border-border">
          {features.map((feature) => {
            const count = taskCount(feature.id);
            return (
              <li key={feature.id} className="px-4 py-2">
                {actions?.removingId === feature.id ? (
                  <ConfirmRow
                    question={featureRemovalText(feature.name, count)}
                    confirmLabel="Remove"
                    busy={actions.busy}
                    questionClassName="min-w-0 flex-1 basis-48 break-words"
                    onConfirm={() => actions.onRemove(feature)}
                    onKeep={() => actions.onKeep(feature)}
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <div className="flex min-w-0 flex-1 basis-48 items-center gap-2 text-sm">
                      <FeatureLabel feature={{ name: feature.name, color: feature.color }} />
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {count} {count === 1 ? "task" : "tasks"}
                      </span>
                    </div>
                    {actions ? (
                      <div className="flex items-center gap-1">
                        <Button
                          id={actions.reopenId(feature.id)}
                          size="sm"
                          variant="ghost"
                          aria-label={`Reopen ${feature.name}`}
                          focusableWhenDisabled
                          disabled={actions.busy}
                          onClick={() => actions.onReopen(feature)}
                          className={ACTION_CLASSES}
                        >
                          Reopen
                        </Button>
                        <Button
                          id={actions.removeId(feature.id)}
                          size="sm"
                          variant="ghost"
                          aria-label={`Remove ${feature.name}`}
                          focusableWhenDisabled
                          disabled={actions.busy}
                          onClick={() => actions.onAskRemoval(feature)}
                          className={cn(ACTION_CLASSES, "hover:text-primary")}
                        >
                          Remove
                        </Button>
                      </div>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
