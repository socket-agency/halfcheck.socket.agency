// Types shared between server and client code. Only `import type` from here
// in client components: the modules these come from touch the database.

export type {
  Agency,
  AgencyRole,
  Attachment,
  Comment,
  Feature,
  Project,
  ProjectRole,
  ProjectStatus,
  Repository,
  ReviewKind,
  Task,
  TaskCreator,
  TaskEventType,
  TaskPriority,
  TaskStatus,
  TaskTeam,
  User,
} from "@/db/schema";
export { reviewKinds, taskCreators, taskPriorities, taskStatuses, taskTeams } from "@/db/schema";
export type { EffectiveRole } from "@/lib/permissions";
export type { CommentWithAuthor } from "@/lib/data/comments";
export type { TaskEventWithActor } from "@/lib/data/events";
export type { BoardSummary, ProjectSummary, StaleTask, StalenessLevel } from "@/lib/data/summary";

/** The signed-in person, as Server Components and the `me` endpoint expose them. */
export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  lastActiveAgencyId: string | null;
}
