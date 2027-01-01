import { after } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { projects, tasks } from "@/db/schema";
import { changeFeed, type Change, type ChangeKind } from "@/lib/change-feed";
import { agencyIdOfProject } from "./shared";

function inBackground(work: () => Promise<void>): void {
  const settled = work().catch((err: unknown) => {
    console.error("Could not announce a change", err);
  });
  try {
    after(settled);
  } catch {
    void settled;
  }
}

export function announceChange({ agencyId, kind, projectId = null, userId = null }: { agencyId: string; kind: ChangeKind } & Partial<Change>): void {
  inBackground(() => changeFeed.publish(agencyId, { kind, projectId, userId }));
}

export function announceProject(projectId: string, kind: ChangeKind): void {
  inBackground(async () => {
    const agencyId = await agencyIdOfProject(projectId);
    if (agencyId) await changeFeed.publish(agencyId, { kind, projectId, userId: null });
  });
}

export function announceTask(taskId: string): void {
  inBackground(async () => {
    const [place] = await db
      .select({ agencyId: projects.agencyId, projectId: tasks.projectId })
      .from(tasks)
      .innerJoin(projects, eq(tasks.projectId, projects.id))
      .where(eq(tasks.id, taskId))
      .limit(1);
    if (place) await changeFeed.publish(place.agencyId, { kind: "task", projectId: place.projectId, userId: null });
  });
}

export function announceAccessChange(projectId: string, userId: string): void {
  inBackground(async () => {
    const agencyId = await agencyIdOfProject(projectId);
    if (agencyId) await changeFeed.publish(agencyId, { kind: "structure", projectId: null, userId });
  });
}
