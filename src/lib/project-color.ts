/** A warm-to-cool ramp that sits next to the ember brand without fighting it. */
export const PROJECT_COLORS = [
  "#F0A868", // amber
  "#E07A5F", // terracotta
  "#D95F8A", // rose
  "#B07CF0", // violet
  "#5B8DEF", // blue
  "#3CB8C9", // teal
  "#4DC48F", // green
  "#C9B458", // olive
] as const;

export type ProjectColor = (typeof PROJECT_COLORS)[number];

/** A stable color for a project, derived from its slug so it is the same on every screen. */
export function projectColor(key: string): ProjectColor {
  // FNV-1a: cheap, deterministic, spreads short similar strings well.
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return PROJECT_COLORS[(hash >>> 0) % PROJECT_COLORS.length];
}

const STRIDE_THAT_VISITS_EVERY_COLOR = 3;

export function repositoryColorAt(placeInProject: number): ProjectColor {
  return PROJECT_COLORS[(placeInProject * STRIDE_THAT_VISITS_EVERY_COLOR) % PROJECT_COLORS.length];
}
