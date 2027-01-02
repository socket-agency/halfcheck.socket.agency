import { NO_FEATURE_LABEL } from "@/lib/feature-view";
import { GENERAL_LABEL } from "@/lib/repository-view";
import { teamLabels } from "@/lib/task-config";
import type { TaskTeam } from "@/lib/types";

export type PersonRef = { kind: "person"; name: string } | { kind: "team"; label: string } | { kind: "gone" };

const isTeam = (value: string): value is TaskTeam => Object.hasOwn(teamLabels, value);

export function resolvePersonRef(value: unknown, nameById: ReadonlyMap<string, string>): PersonRef | null {
  if (typeof value !== "string") return null;
  if (isTeam(value)) return { kind: "team", label: `the ${teamLabels[value]} team` };
  const name = nameById.get(value);
  return name ? { kind: "person", name } : { kind: "gone" };
}

export function personRefText(ref: PersonRef): string {
  if (ref.kind === "person") return ref.name;
  if (ref.kind === "team") return ref.label;
  return "someone no longer on the project";
}

export function repositoryText(value: unknown, nameById: ReadonlyMap<string, string>): string {
  if (typeof value !== "string") return GENERAL_LABEL;
  return nameById.get(value) ?? "a deleted repository";
}

export function featureText(value: unknown, nameById: ReadonlyMap<string, string>): string {
  if (typeof value !== "string") return NO_FEATURE_LABEL;
  return nameById.get(value) ?? "a deleted feature";
}

export function sessionText(value: unknown, nameById: ReadonlyMap<string, string>): string {
  if (typeof value !== "string") return "no session";
  return nameById.get(value) ?? "a deleted session";
}

export function isMigrationArchive(event: { type: string; newValue: unknown; metadata: unknown }): boolean {
  const metadata = event.metadata as Record<string, unknown> | null;
  return event.type === "reviewer_changed" && event.newValue == null && typeof metadata?.migration === "string";
}
