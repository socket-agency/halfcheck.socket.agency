"use client";

import { FeatureLabel } from "@/components/feature-tag";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { NO_FEATURE_ENTRY, openFeatures } from "@/lib/feature-view";
import { cn } from "@/lib/utils";
import { useProject } from "./project-provider";

export function FeaturePicker({
  id,
  value,
  onChange,
  disabled,
  className,
}: {
  id: string;
  value: string | null;
  onChange: (featureId: string | null) => void;
  disabled?: boolean;
  className?: string;
}) {
  const { features } = useProject();
  const entryOf = (featureId: string | null) => features.find((feature) => feature.id === featureId) ?? NO_FEATURE_ENTRY;
  const offered = openFeatures(features);
  const valueNotOffered = offered.some(({ id: offeredId }) => offeredId === value) ? null : value;

  return (
    <Select key={valueNotOffered} value={value} onValueChange={(next) => onChange(next)} disabled={disabled}>
      <SelectTrigger id={id} size="sm" className={cn("max-w-56", className)}>
        <SelectValue>{(current: string | null) => <FeatureLabel feature={entryOf(current)} />}</SelectValue>
      </SelectTrigger>
      <SelectContent align="start" className="w-max max-w-72">
        <SelectItem value={null}>
          <FeatureLabel feature={NO_FEATURE_ENTRY} className="max-w-56" />
        </SelectItem>
        {offered.map((feature) => (
          <SelectItem key={feature.id} value={feature.id}>
            <FeatureLabel feature={feature} className="max-w-56" />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
