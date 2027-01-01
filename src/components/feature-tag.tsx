import { Layers } from "lucide-react";
import type { FeatureEntry } from "@/lib/feature-view";
import { cn } from "@/lib/utils";

type LabelledFeature = Pick<FeatureEntry, "name" | "color"> & Partial<Pick<FeatureEntry, "finished">>;

export function FeatureLabel({ feature, className }: { feature: LabelledFeature; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5", className)}>
      <Layers aria-hidden className="size-3.5 shrink-0" style={{ color: feature.color }} />
      <span className="truncate">{feature.name}</span>
      {feature.finished ? <span className="shrink-0 text-muted-foreground"> (finished)</span> : null}
    </span>
  );
}

export function FeatureTag({ feature, className }: { feature: FeatureEntry; className?: string }) {
  return (
    <span className={cn("inline-flex max-w-full min-w-0 items-center gap-1 text-[11px] leading-4 text-muted-foreground", className)}>
      <Layers aria-hidden className="size-3 shrink-0" style={{ color: feature.color }} />
      <span className="truncate">{feature.name}</span>
    </span>
  );
}
