"use client";

import { FeatureLabel } from "@/components/feature-tag";
import { openFeatures } from "@/lib/feature-view";
import { canManageFeatures } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { BESIDE_THE_LANES, BoardLanes, type BoardLanesProps } from "./board-lanes";
import { useProject } from "./project-provider";

const NOTE_CLASSES = cn(BESIDE_THE_LANES, "px-2 text-sm text-muted-foreground");

function FeaturesIntro({ title, canManage }: { title: string; canManage: boolean }) {
  return (
    <div role="note" aria-label="About features" className={cn(BESIDE_THE_LANES, "mb-6 space-y-1 rounded-xl border border-dashed border-border p-4")}>
      <p className="text-sm font-medium">{title}</p>
      <p className="text-sm text-muted-foreground">
        A feature groups the tasks of one piece of work, such as a new checkout, even when they are in different
        repositories. Each open feature has its own row here, and its tasks show its name on the board.
        {canManage ? null : " An agency owner or a manager of the project can add a feature."}
      </p>
    </div>
  );
}

export function FeatureLanes({
  lanes,
  note,
  filtered,
  ...board
}: Omit<BoardLanesProps, "intro" | "footer" | "renderLaneName"> & { note: string | null; filtered: boolean }) {
  const { role, features } = useProject();
  const canManage = canManageFeatures(role);
  const noneOpen = openFeatures(features).length === 0;
  const nothingToGroup = noneOpen && !filtered && lanes.every(({ count }) => count === 0);
  const filterHidesEveryLane = lanes.length === 0;

  return (
    <BoardLanes
      {...board}
      lanes={nothingToGroup ? [] : lanes}
      renderLaneName={(entry) => <FeatureLabel feature={entry} />}
      intro={
        filterHidesEveryLane ? (
          <p className={NOTE_CLASSES}>
            The filter names only finished features, which have no row here. Their tasks are in the Columns view.
          </p>
        ) : noneOpen ? (
          <FeaturesIntro title={features.length === 0 ? "No features yet" : "No open features"} canManage={canManage} />
        ) : null
      }
      footer={note ? <p className={cn(NOTE_CLASSES, "mt-4")}>{note}</p> : null}
    />
  );
}
