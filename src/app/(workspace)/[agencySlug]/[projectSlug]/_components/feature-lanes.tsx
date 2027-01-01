"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { ConfirmRow } from "@/components/confirm-row";
import { FeatureLabel } from "@/components/feature-tag";
import { Button } from "@/components/ui/button";
import { useFocusNext } from "@/hooks/use-focus-next";
import { ApiError } from "@/lib/api-client";
import { featureRemovalText, type FeatureEntry } from "@/lib/feature-view";
import { canManageFeatures } from "@/lib/permissions";
import { NO_FEATURE } from "@/lib/schemas/task";
import { hasActiveFilters, type TaskFilters } from "@/lib/task-filters";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BESIDE_THE_LANES, BoardLanes, type BoardLanesProps } from "./board-lanes";
import { FeatureMenu } from "./feature-menu";
import { FeatureNameField } from "./feature-name-field";
import { FinishedFeatures } from "./finished-features";
import { useProject } from "./project-provider";
import { useFeatureWrites } from "./use-feature-writes";

const NOTE_CLASSES = cn(BESIDE_THE_LANES, "px-2 text-sm text-muted-foreground");

type AddPlace = "intro" | "footer";
type OpenForm =
  | { kind: "none"; focusId?: string }
  | { kind: "add"; place: AddPlace }
  | { kind: "rename" | "remove"; featureId: string; finished: boolean };

type LaneFeature = Pick<FeatureEntry, "id" | "name">;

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
  tasks,
  note,
  filters,
  ...board
}: Pick<BoardLanesProps, "lanes" | "collapsedLanes" | "draggedLaneId" | "onCollapse" | "renderHeader" | "renderCell"> & {
  tasks: readonly Task[];
  note: string | null;
  filters: TaskFilters;
}) {
  const id = useId();
  const { role, features } = useProject();
  const writes = useFeatureWrites();
  const [form, setForm] = useState<OpenForm>(CLOSED);
  const shownForm = useRef(form);
  const [busy, setBusy] = useState(false);
  const focusNext = useFocusNext();
  const canManage = canManageFeatures(role);
  const finished = features.filter((feature) => feature.finished);
  const noneOpen = finished.length === features.length;
  const nothingToGroup = noneOpen && !hasActiveFilters(filters) && lanes.every(({ count }) => count === 0);
  const filterHidesEveryLane = lanes.length === 0;
  const addsInIntro = form.kind === "add" && form.place === "intro";
  const showsIntro = addsInIntro || (noneOpen && !filterHidesEveryLane);
  const addPlace: AddPlace = form.kind === "add" ? form.place : showsIntro ? "intro" : "footer";
  const title = features.length === 0 ? "No features yet" : noneOpen ? "No open features" : "Features";
  const formOf = "featureId" in form ? form : null;
  const addButtonId = `${id}-add`;
  const finishedToggleId = `${id}-finished`;
  const reopenId = (featureId: string) => `${id}-reopen-${featureId}`;
  const removeId = (featureId: string) => `${id}-remove-${featureId}`;
  const menuId = (featureId: string) => `${id}-menu-${featureId}`;
  const nearestMenuIds = (featureId: string) => {
    const laneIds = lanes.map(({ entry }) => entry.id);
    const place = laneIds.indexOf(featureId);
    return [...laneIds.slice(place + 1), ...laneIds.slice(0, place).reverse()].map(menuId);
  };
  const featureOfForm = formOf && features.find((feature) => feature.id === formOf.featureId);
  if (featureOfForm && formOf && featureOfForm.finished !== formOf.finished) {
    setForm({ kind: "none", focusId: featureOfForm.finished ? finishedToggleId : menuId(featureOfForm.id) });
  }
  const taskCount = (featureId: string) => tasks.filter((task) => task.featureId === featureId).length;

  useLayoutEffect(() => {
    shownForm.current = form;
    const focusIsLost = document.activeElement === document.body;
    if (form.kind === "none" && form.focusId && focusIsLost) document.getElementById(form.focusId)?.focus();
  }, [form]);

  function close(...focusIds: string[]) {
    const anotherFormIsOpen = shownForm.current !== form;
    if (anotherFormIsOpen) return;
    focusNext(...focusIds);
    setForm(CLOSED);
  }

  async function add(name: string) {
    const added = await writes.add(name);
    toast.success(`${name} added`, { description: filters.featureId ? "The filters hide it on this board." : undefined });
    close(...(addPlace === "intro" ? [menuId(added.id)] : []), addButtonId);
  }

  async function rename(featureId: string, name: string) {
    await writes.update(featureId, { name });
    toast.success(`${name} saved`);
    close(menuId(featureId));
  }

  async function attempt(write: () => Promise<unknown>, fallback: string) {
    setBusy(true);
    try {
      await write();
    } catch (failure) {
      toast.error(failure instanceof ApiError ? failure.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  function keepPlace(vanishingId: string, ...nextIds: string[]) {
    const focused = document.activeElement;
    const isInVanishingMenu = focused?.closest<HTMLElement>("[data-menu-of]")?.dataset.menuOf === vanishingId;
    if (!focused || focused === document.body || focused.id === vanishingId || isInVanishingMenu) focusNext(...nextIds);
  }

  const finish = ({ id: featureId, name }: LaneFeature) =>
    attempt(async () => {
      await writes.update(featureId, { finished: true });
      toast.success(`${name} marked finished`);
      keepPlace(menuId(featureId), ...nearestMenuIds(featureId), finishedToggleId);
    }, "Could not change the feature");

  const reopen = ({ id: featureId, name }: LaneFeature) =>
    attempt(async () => {
      await writes.update(featureId, { finished: false });
      toast.success(`${name} reopened`);
      keepPlace(reopenId(featureId), menuId(featureId), finishedToggleId, addButtonId);
    }, "Could not change the feature");

  const remove = ({ id: featureId, name }: LaneFeature, ...nextIds: string[]) =>
    attempt(async () => {
      await writes.remove(featureId);
      toast.success(`${name} removed`);
      close(...nextIds, addButtonId);
    }, "Could not remove the feature");

  function laneHeading(feature: LaneFeature, heading: ReactNode) {
    if (!canManage || feature.id === NO_FEATURE) return heading;
    const opened = formOf?.featureId === feature.id ? formOf.kind : null;
    if (opened === "rename") {
      return (
        <FeatureNameField
          initialName={feature.name}
          submitLabel="Save"
          onSubmit={(name) => rename(feature.id, name)}
          onCancel={() => close(menuId(feature.id))}
          className="py-1"
        />
      );
    }
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <div className="flex max-w-full min-w-0 items-center gap-1">
          {heading}
          {opened === null ? (
            <FeatureMenu
              id={menuId(feature.id)}
              name={feature.name}
              busy={busy}
              onRename={() => setForm({ kind: "rename", featureId: feature.id, finished: false })}
              onFinish={() => void finish(feature)}
              onRemove={() => setForm({ kind: "remove", featureId: feature.id, finished: false })}
            />
          ) : null}
        </div>
        {opened === "remove" ? (
          <ConfirmRow
            question={featureRemovalText(feature.name, taskCount(feature.id))}
            confirmLabel="Remove"
            busy={busy}
            className="px-2 py-1"
            questionClassName="min-w-0 break-words"
            onConfirm={() => void remove(feature)}
            onKeep={() => close(menuId(feature.id))}
          />
        ) : null}
      </div>
    );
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
      renderLaneHeading={laneHeading}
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
          {finished.length > 0 ? (
            <div className={cn(BESIDE_THE_LANES, "mt-4")}>
              <FinishedFeatures
                toggleId={finishedToggleId}
                features={finished}
                taskCount={taskCount}
                note={note}
                actions={
                  canManage
                    ? {
                        busy,
                        removingId: formOf?.kind === "remove" ? formOf.featureId : null,
                        reopenId,
                        removeId,
                        onReopen: (feature) => void reopen(feature),
                        onAskRemoval: ({ id: featureId }) => setForm({ kind: "remove", featureId, finished: true }),
                        onRemove: (feature) => void remove(feature, finishedToggleId),
                        onKeep: ({ id: featureId }) => close(removeId(featureId)),
                      }
                    : null
                }
              />
            </div>
          ) : null}
        </>
      }
    />
  );
}
