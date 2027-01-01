import { repositoryColorAt } from "@/lib/project-color";
import { removalText } from "@/lib/repository-view";
import { NO_FEATURE } from "@/lib/schemas/task";

export const NO_FEATURE_LABEL = "No feature";

export interface FeatureEntry {
  id: string;
  name: string;
  color: string;
  finished: boolean;
}

export const NO_FEATURE_ENTRY: FeatureEntry = {
  id: NO_FEATURE,
  name: NO_FEATURE_LABEL,
  color: "var(--muted-foreground)",
  finished: false,
};

interface StoredFeature {
  id: string;
  name: string;
  finishedAt: Date | string | null;
}

export function withFeatureColors(featuresInListOrder: readonly StoredFeature[]): FeatureEntry[] {
  return featuresInListOrder.map(({ id, name, finishedAt }, place) => ({
    id,
    name,
    color: repositoryColorAt(place),
    finished: finishedAt !== null,
  }));
}

export function withStoredFeature(features: readonly FeatureEntry[], { id, name, finishedAt }: StoredFeature): FeatureEntry[] {
  const fields = { name, finished: finishedAt !== null };
  if (!features.some((feature) => feature.id === id)) return [...features, { id, color: repositoryColorAt(features.length), ...fields }];
  return features.map((feature) => (feature.id === id ? { ...feature, ...fields } : feature));
}

export function withoutFeature(features: readonly FeatureEntry[], featureId: string): FeatureEntry[] {
  return features
    .filter(({ id }) => id !== featureId)
    .map((feature, place) => ({ ...feature, color: repositoryColorAt(place) }));
}

export function openFeatures<T extends { finished: boolean }>(features: readonly T[]): T[] {
  return features.filter((feature) => !feature.finished);
}

export function openFirst<T extends { finished: boolean }>(features: readonly T[]): T[] {
  return [...openFeatures(features), ...features.filter((feature) => feature.finished)];
}

export function featureRemovalText(name: string, taskCount: number): string {
  return removalText(name, taskCount, NO_FEATURE_LABEL);
}

export function featureEntries(features: readonly FeatureEntry[]): FeatureEntry[] {
  return features.length > 0 ? [...features, NO_FEATURE_ENTRY] : [];
}

export function knownFeatureIds(
  filter: readonly string[] | undefined,
  features: readonly FeatureEntry[],
): string[] | undefined {
  const entries = featureEntries(features);
  const known = filter?.filter((id) => entries.some((entry) => entry.id === id)) ?? [];
  return known.length > 0 ? known : undefined;
}

export function openFeatureId(featureId: string | null, features: readonly FeatureEntry[]): string | null {
  return openFeatures(features).find(({ id }) => id === featureId)?.id ?? null;
}

export function featureIdOfNewTask(
  filter: readonly string[] | undefined,
  features: readonly FeatureEntry[],
): string | null {
  const known = knownFeatureIds(filter, features);
  return known?.length === 1 ? openFeatureId(known[0], features) : null;
}
