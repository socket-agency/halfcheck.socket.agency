import type { StalenessLevel } from "@/lib/data/summary";

export const stalenessLevels: readonly StalenessLevel[] = ["aging", "stale", "abandoned"];

export const stalenessConfig: Record<StalenessLevel, { label: string; color: string }> = {
  aging: { label: "Aging", color: "#F0A868" },
  stale: { label: "Stale", color: "#D4453A" },
  abandoned: { label: "Abandoned", color: "#FF4444" },
};

const GOOD = "#34D399";

/** How to read a 0–100 staleness score: one label and one colour per band. */
export function stalenessHealth(score: number): { label: string; color: string } {
  if (score === 0) return { label: "Pristine", color: GOOD };
  if (score < 20) return { label: "Healthy", color: GOOD };
  if (score <= 50) return { label: "Needs attention", color: stalenessConfig.aging.color };
  return { label: "Critical", color: stalenessConfig.abandoned.color };
}

export function countByLevel(
  tasks: readonly { stalenessLevel: StalenessLevel }[],
): Record<StalenessLevel, number> {
  const counts: Record<StalenessLevel, number> = { aging: 0, stale: 0, abandoned: 0 };
  for (const task of tasks) counts[task.stalenessLevel] += 1;
  return counts;
}
