"use client";

import { useRef, useState, type Ref } from "react";
import { Plus } from "lucide-react";
import { FeatureLabel } from "@/components/feature-tag";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useFocusNext } from "@/hooks/use-focus-next";
import { NO_FEATURE_ENTRY, openFeatures } from "@/lib/feature-view";
import { canManageFeatures } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { FeatureNameField, type UnfinishedName } from "./feature-name-field";
import { useProject } from "./project-provider";
import { useFeatureWrites } from "./use-feature-writes";

const ADD_A_FEATURE = "new";

export function FeaturePicker({
  id,
  value,
  onChange,
  disabled,
  unfinishedName,
  className,
}: {
  id: string;
  value: string | null;
  onChange: (featureId: string | null) => unknown;
  disabled?: boolean;
  unfinishedName?: Ref<UnfinishedName>;
  className?: string;
}) {
  const { role, features } = useProject();
  const writes = useFeatureWrites();
  const [naming, setNaming] = useState(false);
  const opensForm = useRef(false);
  const focusNext = useFocusNext();
  const entryOf = (featureId: string | null) => features.find((feature) => feature.id === featureId) ?? NO_FEATURE_ENTRY;
  const offered = openFeatures(features);
  const valueNotOffered = offered.some(({ id: offeredId }) => offeredId === value) ? null : value;

  function choose(next: string | null) {
    opensForm.current = next === ADD_A_FEATURE;
    if (opensForm.current) setNaming(true);
    else void onChange(next);
  }

  function closeForm() {
    opensForm.current = false;
    focusNext(id);
    setNaming(false);
  }

  async function add(name: string) {
    const feature = await writes.add(name);
    await onChange(feature.id);
    closeForm();
  }

  if (naming) return <FeatureNameField ref={unfinishedName} submitLabel="Add" onSubmit={add} onCancel={closeForm} />;

  return (
    <Select key={valueNotOffered} value={value} onValueChange={choose} disabled={disabled}>
      <SelectTrigger id={id} size="sm" className={cn("max-w-56", className)}>
        <SelectValue>{(current: string | null) => <FeatureLabel feature={entryOf(current)} />}</SelectValue>
      </SelectTrigger>
      <SelectContent align="start" className="w-max max-w-72" finalFocus={() => !opensForm.current}>
        <SelectItem value={null}>
          <FeatureLabel feature={NO_FEATURE_ENTRY} className="max-w-56" />
        </SelectItem>
        {offered.map((feature) => (
          <SelectItem key={feature.id} value={feature.id}>
            <FeatureLabel feature={feature} className="max-w-56" />
          </SelectItem>
        ))}
        {canManageFeatures(role) ? (
          <>
            <SelectSeparator />
            <SelectItem value={ADD_A_FEATURE}>
              <span className="flex items-center gap-1.5">
                <Plus aria-hidden className="size-3.5" />
                New feature...
              </span>
            </SelectItem>
          </>
        ) : null}
      </SelectContent>
    </Select>
  );
}
