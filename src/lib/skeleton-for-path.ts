export type SkeletonKind = "dashboard" | "board" | "allTasks" | "members" | "apiKeys" | "settings";

const AGENCY_PAGES: Record<string, SkeletonKind> = {
  "all-tasks": "allTasks",
  members: "members",
  "api-keys": "apiKeys",
  settings: "settings",
};

const PROJECT_PAGES: Record<string, SkeletonKind> = {
  members: "members",
  settings: "settings",
};

export function skeletonForPath(pathname: string): SkeletonKind {
  const [, first, second] = pathname.split("/").filter(Boolean);
  if (!first) return "dashboard";
  if (Object.hasOwn(AGENCY_PAGES, first)) return AGENCY_PAGES[first];
  if (second && Object.hasOwn(PROJECT_PAGES, second)) return PROJECT_PAGES[second];
  return "board";
}
