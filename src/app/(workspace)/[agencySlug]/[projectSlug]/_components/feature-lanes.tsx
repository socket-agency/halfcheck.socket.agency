"use client";

import { useId, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { FeatureLabel } from "@/components/feature-tag";
import { Button } from "@/components/ui/button";
import { useFocusNext } from "@/hooks/use-focus-next";
import { openFeatures } from "@/lib/feature-view";
import { canManageFeatures } from "@/lib/permissions";
import { hasActiveFilters, type TaskFilters } from "@/lib/task-filters";
import { cn } from "@/lib/utils";
import { BESIDE_THE_LANES, BoardLanes, type BoardLanesProps } from "./board-lanes";
import { FeatureNameField } from "./feature-name-field";
import { useProject } from "./project-provider";
import { useFeatureWrites } from "./use-feature-writes";

const NOTE_CLASSES = cn(BESIDE_THE_LANES, "px-2 text-sm text-muted-foreground");

type AddPlace = "intro" | "footer";
type OpenForm = { kind: "none" } | { kind: "add"; place: AddPlace };

const CLOSED: OpenForm = { kind: "none" };

function FeaturesIntro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="note" aria-label="About features" className={cn(BESIDE_THE_LANES, "mb-6 space-y-3 rounded-xl border border-dashed border-border p-4")}>
      <div className="space-y-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">
          A feature groups the tasks of one piece of work, such as a new checkout, even when they are in different
          repositories. Each open feature has its own row here, and its tasks show its name on the board.
        </p>
      </div>
      {children}
    </div>
  );
}

export function FeatureLanes({
  lanes,
  note,
  filters,
  ...board
}: Omit<BoardLanesProps, "intro" | "footer" | "renderLaneName"> & { note: string | null; filters: TaskFilters }) {
  const id = useId();
  const { role, features } = useProject();
  const writes = useFeatureWrites();
  const [form, setForm] = useState<OpenForm>(CLOSED);
  const focusNext = useFocusNext();
  const canManage = canManageFeatures(role);
  const noneOpen = openFeatures(features).length === 0;
  const nothingToGroup = noneOpen && !hasActiveFilters(filters) && lanes.every(({ count }) => count === 0);
  const filterHidesEveryLane = lanes.length === 0;
  const addsInIntro = form.kind === "add" && form.place === "intro";
  const showsIntro = addsInIntro || (noneOpen && !filterHidesEveryLane);
  const addPlace: AddPlace = form.kind === "add" ? form.place : showsIntro ? "intro" : "footer";
  const title = features.length === 0 ? "No features yet" : noneOpen ? "No open features" : "Features";
  const addButtonId = `${id}-add`;

  function close(focusId: string) {
    focusNext(focusId);
    setForm(CLOSED);
  }

  async function add(name: string) {
    await writes.add(name);
    toast.success(`${name} added`, { description: filters.featureId ? "The filters hide it on this board." : undefined });
    close(addButtonId);
  }

  const addition = !canManage ? null : form.kind === "add" ? (
    <FeatureNameField submitLabel="Add" onSubmit={add} onCancel={() => close(addButtonId)} />
  ) : (
    <Button
      id={addButtonId}
      variant={addPlace === "intro" ? "outline" : "ghost"}
      onClick={() => setForm({ kind: "add", place: addPlace })}
      className={cn("pointer-coarse:h-11", addPlace === "footer" && "text-muted-foreground")}
    >
      <Plus aria-hidden data-icon="inline-start" />
      New feature
    </Button>
  );

  return (
    <BoardLanes
      {...board}
      lanes={nothingToGroup ? [] : lanes}
      renderLaneName={(entry) => <FeatureLabel feature={entry} />}
      intro={
        showsIntro ? (
          <FeaturesIntro title={title}>
            {canManage ? (
              addPlace === "intro" && addition
            ) : (
              <p className="text-sm text-muted-foreground">An agency owner or a manager of the project can add a feature.</p>
            )}
          </FeaturesIntro>
        ) : filterHidesEveryLane ? (
          <p className={NOTE_CLASSES}>
            The filter names only finished features, which have no row here. Their tasks are in the Columns view.
          </p>
        ) : null
      }
      footer={
        <>
          {addition && addPlace === "footer" ? <div className={cn(BESIDE_THE_LANES, "mt-2")}>{addition}</div> : null}
          {note ? <p className={cn(NOTE_CLASSES, "mt-4")}>{note}</p> : null}
        </>
      }
    />
  );
}
