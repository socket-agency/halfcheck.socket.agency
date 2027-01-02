import {
  pgTable,
  uuid,
  text,
  integer,
  bigint,
  bigserial,
  boolean,
  date,
  timestamp,
  jsonb,
  index,
  unique,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { eq, sql } from "drizzle-orm";

/** DB-level guard mirroring a TypeScript enum column. */
const enumCheck = (name: string, column: string, values: readonly string[]) =>
  check(name, sql.raw(`"${column}" IN (${values.map((v) => `'${v}'`).join(", ")})`));

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const agencyRoles = ["owner", "member"] as const;
export type AgencyRole = (typeof agencyRoles)[number];

export const projectRoles = ["manager", "contributor", "client"] as const;
export type ProjectRole = (typeof projectRoles)[number];

export const projectStatuses = ["active", "archived"] as const;
export type ProjectStatus = (typeof projectStatuses)[number];

export const taskStatuses = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "to_deploy",
  "done",
] as const;
export type TaskStatus = (typeof taskStatuses)[number];

export const reviewKinds = ["human", "opus", "fable"] as const;
export type ReviewKind = (typeof reviewKinds)[number];

export const taskPriorities = ["low", "medium", "high", "urgent"] as const;
export type TaskPriority = (typeof taskPriorities)[number];

export const taskCreators = ["person", "agent"] as const;
export type TaskCreator = (typeof taskCreators)[number];
export const taskTeams = ["agency", "client"] as const;
export type TaskTeam = (typeof taskTeams)[number];

export const viewScopes = ["project", "agency", "global"] as const;
export type ViewScope = (typeof viewScopes)[number];

export const emailTypes = ["event", "digest"] as const;
export type EmailType = (typeof emailTypes)[number];

export const taskEventTypes = [
  "task_created",
  "status_changed",
  "priority_changed",
  "assignee_changed",
  "reviewer_changed",
  "due_date_changed",
  "title_changed",
  "description_changed",
  "deploy_note_changed",
  "review_changed",
  "repository_changed",
  "feature_changed",
  "session_changed",
  "comment_added",
  "attachment_added",
  "attachment_removed",
  "task_deleted",
] as const;
export type TaskEventType = (typeof taskEventTypes)[number];

export const messageRoles = ["user", "assistant", "system"] as const;
export type MessageRole = (typeof messageRoles)[number];

// ---------------------------------------------------------------------------
// Tables — Multi-tenant hierarchy: Agency → Project → Task
// ---------------------------------------------------------------------------

export const agencies = pgTable("agencies", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logoUrl: text("logo_url"),
  anthropicApiKey: text("anthropic_api_key"),
  allowClientApiKeys: boolean("allow_client_api_keys").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const agencyMembers = pgTable(
  "agency_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: agencyRoles }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("agency_members_agency_user").on(table.agencyId, table.userId),
    index("agency_members_user_id_idx").on(table.userId),
    enumCheck("agency_members_role_check", "role", agencyRoles),
  ],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description"),
    status: text("status", { enum: projectStatuses })
      .notNull()
      .default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    unique("projects_agency_slug").on(table.agencyId, table.slug),
    enumCheck("projects_status_check", "status", projectStatuses),
  ],
);

export const projectMembers = pgTable(
  "project_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: projectRoles }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("project_members_project_user").on(table.projectId, table.userId),
    index("project_members_user_id_idx").on(table.userId),
    enumCheck("project_members_role_check", "role", projectRoles),
  ],
);

/**
 * Slugs that a project had before it was given a new slug. An old address keeps leading to the project,
 * and no other project of the agency can take a slug that is listed here.
 */
export const projectFormerSlugs = pgTable(
  "project_former_slugs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("project_former_slugs_agency_slug").on(table.agencyId, table.slug),
    index("project_former_slugs_project_id_idx").on(table.projectId),
  ],
);

export const repositories = pgTable(
  "repositories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    remote: text("remote"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("repositories_project_name").on(table.projectId, sql`lower(${table.name})`),
    unique("repositories_project_remote").on(table.projectId, table.remote),
    index("repositories_project_id_idx").on(table.projectId),
  ],
);

export const features = pgTable(
  "features",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("features_project_name").on(table.projectId, sql`lower(${table.name})`),
    index("features_project_id_idx").on(table.projectId),
  ],
);

// ---------------------------------------------------------------------------
// Users — global identity, no inherent role (roles are per-agency/project)
// ---------------------------------------------------------------------------

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  password: text("password").notNull(),
  avatarUrl: text("avatar_url"),
  lastActiveAgencyId: uuid("last_active_agency_id").references(
    () => agencies.id,
    { onDelete: "set null" },
  ),
  tokenVersion: integer("token_version").default(0).notNull(),
  isDeleted: boolean("is_deleted").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const agentSessions = pgTable(
  "agent_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    repositoryId: uuid("repository_id").references(() => repositories.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    claudeSessionId: text("claude_session_id"),
    directory: text("directory"),
    host: text("host"),
    startedBy: uuid("started_by")
      .notNull()
      .references(() => users.id),
    readSeq: bigint("read_seq", { mode: "number" }).notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("agent_sessions_claude_session_id")
      .on(table.claudeSessionId)
      .where(sql`${table.claudeSessionId} is not null`),
    index("agent_sessions_project_id_idx").on(table.projectId),
  ],
);

// ---------------------------------------------------------------------------
// Tasks — belong to a project
// ---------------------------------------------------------------------------

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status", { enum: taskStatuses }).notNull().default("backlog"),
    priority: text("priority", { enum: taskPriorities })
      .notNull()
      .default("medium"),
    assignedTo: uuid("assigned_to").references(() => users.id, {
      onDelete: "set null",
    }),
    team: text("team", { enum: taskTeams }).notNull().default("agency"),
    reviewerId: uuid("reviewer_id").references(() => users.id, {
      onDelete: "set null",
    }),
    repositoryId: uuid("repository_id").references(() => repositories.id, {
      onDelete: "set null",
    }),
    featureId: uuid("feature_id").references(() => features.id, {
      onDelete: "set null",
    }),
    sessionId: uuid("session_id").references(() => agentSessions.id, {
      onDelete: "set null",
    }),
    sessionSince: timestamp("session_since", { withTimezone: true }),
    position: integer("position").notNull().default(0),
    dueDate: date("due_date"),
    deployNote: text("deploy_note"),
    reviewsPassed: text("reviews_passed", { enum: reviewKinds }).array().notNull().default([]),
    createdBy: uuid("created_by").references(() => users.id),
    createdVia: text("created_via", { enum: taskCreators }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    isDeleted: boolean("is_deleted").notNull().default(false),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("tasks_project_id_idx").on(table.projectId),
    index("tasks_project_status_position_idx").on(
      table.projectId,
      table.status,
      table.position,
    ),
    index("tasks_repository_id_idx").on(table.repositoryId),
    index("tasks_feature_id_idx").on(table.featureId),
    index("tasks_session_id_idx").on(table.sessionId),
    enumCheck("tasks_status_check", "status", taskStatuses),
    enumCheck("tasks_priority_check", "priority", taskPriorities),
    enumCheck("tasks_team_check", "team", taskTeams),
    enumCheck("tasks_created_via_check", "created_via", taskCreators),
    check(
      "tasks_reviews_passed_check",
      sql.raw(`"reviews_passed" <@ ARRAY[${reviewKinds.map((kind) => `'${kind}'`).join(", ")}]::text[]`),
    ),
  ],
);

/** Reusable filter to exclude soft-deleted tasks from queries. */
export const notDeleted = eq(tasks.isDeleted, false);

// ---------------------------------------------------------------------------
// Task-related tables (unchanged structure, just references)
// ---------------------------------------------------------------------------

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Insertion order; `created_at` is shared by rows written in one transaction. */
    seq: bigserial("seq", { mode: "number" }).notNull(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id),
    body: text("body").notNull(),
    createdVia: text("created_via", { enum: taskCreators }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("comments_task_id_seq_idx").on(table.taskId, table.seq),
    index("comments_seq_idx").on(table.seq),
    enumCheck("comments_created_via_check", "created_via", taskCreators),
  ],
);

export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id),
    url: text("url").notNull(),
    pathname: text("pathname").notNull(),
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  // One blob can be registered once: blocks re-registering another task's file.
  (table) => [unique("attachments_url_unique").on(table.url)],
);

export const taskEvents = pgTable(
  "task_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Insertion order; several events of one update share `created_at`. */
    seq: bigserial("seq", { mode: "number" }).notNull(),
    taskId: uuid("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id),
    type: text("type", { enum: taskEventTypes }).notNull(),
    oldValue: jsonb("old_value"),
    newValue: jsonb("new_value"),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("task_events_task_id_idx").on(table.taskId),
    enumCheck("task_events_type_check", "type", taskEventTypes),
  ],
);

// ---------------------------------------------------------------------------
// API keys — scoped to an agency
// ---------------------------------------------------------------------------

export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    keyPrefix: text("key_prefix").notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (table) => [index("api_keys_agency_id_idx").on(table.agencyId)],
);

// ---------------------------------------------------------------------------
// Invites — the only way a new account comes into existence
// ---------------------------------------------------------------------------

export const inviteRoles = [...agencyRoles, ...projectRoles] as const;

export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    role: text("role", { enum: inviteRoles }).notNull(),
    invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (table) => [
    index("invites_email_idx").on(table.email),
    enumCheck("invites_role_check", "role", inviteRoles),
  ],
);

// ---------------------------------------------------------------------------
// Email tracking (unchanged)
// ---------------------------------------------------------------------------

export const sentEmails = pgTable(
  "sent_emails",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type", { enum: emailTypes }).notNull(),
    subject: text("subject").notNull(),
    resendId: text("resend_id"),
    taskId: uuid("task_id").references(() => tasks.id, { onDelete: "set null" }),
    eventType: text("event_type"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  () => [enumCheck("sent_emails_type_check", "type", emailTypes)],
);

// ---------------------------------------------------------------------------
// AI conversations — scoped to an agency
// ---------------------------------------------------------------------------

export const conversations = pgTable(
  "conversations",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "cascade" }),
    title: text("title"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("conversations_agency_user_idx").on(table.agencyId, table.userId)],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: text("id").primaryKey(),
    /** Insertion order within a conversation. */
    seq: bigserial("seq", { mode: "number" }).notNull(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role", { enum: messageRoles }).notNull(),
    parts: jsonb("parts").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("chat_messages_conversation_id_idx").on(table.conversationId),
    enumCheck("chat_messages_role_check", "role", messageRoles),
  ],
);

// ---------------------------------------------------------------------------
// Saved views — per-user filter presets
// ---------------------------------------------------------------------------

export const savedViews = pgTable(
  "saved_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    agencyId: uuid("agency_id")
      .notNull()
      .references(() => agencies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    scope: text("scope", { enum: viewScopes }).notNull(),
    projectId: uuid("project_id").references(() => projects.id, {
      onDelete: "cascade",
    }),
    filters: jsonb("filters").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("saved_views_user_id_idx").on(table.userId),
    enumCheck("saved_views_scope_check", "scope", viewScopes),
  ],
);

// ---------------------------------------------------------------------------
// Type exports
// ---------------------------------------------------------------------------

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Agency = typeof agencies.$inferSelect;
export type NewAgency = typeof agencies.$inferInsert;
export type AgencyMember = typeof agencyMembers.$inferSelect;
export type NewAgencyMember = typeof agencyMembers.$inferInsert;
export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type ProjectMember = typeof projectMembers.$inferSelect;
export type NewProjectMember = typeof projectMembers.$inferInsert;
export type Repository = typeof repositories.$inferSelect;
export type NewRepository = typeof repositories.$inferInsert;
export type Feature = typeof features.$inferSelect;
export type NewFeature = typeof features.$inferInsert;
export type AgentSession = typeof agentSessions.$inferSelect;
export type NewAgentSession = typeof agentSessions.$inferInsert;
export type Task = typeof tasks.$inferSelect;
export type NewTask = typeof tasks.$inferInsert;
export type Comment = typeof comments.$inferSelect;
export type NewComment = typeof comments.$inferInsert;
export type Attachment = typeof attachments.$inferSelect;
export type NewAttachment = typeof attachments.$inferInsert;
export type Conversation = typeof conversations.$inferSelect;
export type NewConversation = typeof conversations.$inferInsert;
export type ChatMessage = typeof chatMessages.$inferSelect;
export type NewChatMessage = typeof chatMessages.$inferInsert;
export type ApiKey = typeof apiKeys.$inferSelect;
export type NewApiKey = typeof apiKeys.$inferInsert;
export type TaskEvent = typeof taskEvents.$inferSelect;
export type NewTaskEvent = typeof taskEvents.$inferInsert;
export type SentEmail = typeof sentEmails.$inferSelect;
export type NewSentEmail = typeof sentEmails.$inferInsert;
export type SavedView = typeof savedViews.$inferSelect;
export type NewSavedView = typeof savedViews.$inferInsert;

/** User type without the password hash — safe for passing around. */
export type SafeUser = Omit<User, "password">;
export type Invite = typeof invites.$inferSelect;
