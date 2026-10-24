import type { UIMessage } from "ai";

/** The project the viewer is looking at, if the path sits inside one of the agency's projects. */
export function projectSlugFromPath(pathname: string, agencySlug: string, projectSlugs: readonly string[]): string | undefined {
  const [agency, project] = pathname.split("/").filter(Boolean);
  if (agency !== agencySlug || !project) return undefined;
  return projectSlugs.includes(project) ? project : undefined;
}

export interface StoredChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  parts: unknown;
}

/** Stored history as the chat hook expects it; rows with unusable parts are skipped rather than crashing the panel. */
export function toUIMessages(stored: readonly StoredChatMessage[]): UIMessage[] {
  return stored.flatMap((message) =>
    Array.isArray(message.parts) ? [{ id: message.id, role: message.role, parts: message.parts as UIMessage["parts"] }] : [],
  );
}
