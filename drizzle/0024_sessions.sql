CREATE TABLE "agent_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"repository_id" uuid,
	"name" text NOT NULL,
	"claude_session_id" text,
	"directory" text,
	"host" text,
	"started_by" uuid NOT NULL,
	"read_seq" bigint DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "created_via" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "session_id" uuid;--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "session_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_sessions" ADD CONSTRAINT "agent_sessions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_sessions" ADD CONSTRAINT "agent_sessions_repository_id_repositories_id_fk" FOREIGN KEY ("repository_id") REFERENCES "public"."repositories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_sessions" ADD CONSTRAINT "agent_sessions_started_by_users_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_sessions_claude_session_id" ON "agent_sessions" USING btree ("claude_session_id") WHERE "agent_sessions"."claude_session_id" is not null;--> statement-breakpoint
CREATE INDEX "agent_sessions_project_id_idx" ON "agent_sessions" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_session_id_agent_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."agent_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "comments_task_id_seq_idx" ON "comments" USING btree ("task_id","seq");--> statement-breakpoint
CREATE INDEX "comments_seq_idx" ON "comments" USING btree ("seq");--> statement-breakpoint
CREATE INDEX "tasks_session_id_idx" ON "tasks" USING btree ("session_id");--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_created_via_check" CHECK ("created_via" IN ('person', 'agent'));--> statement-breakpoint
ALTER TABLE "task_events" DROP CONSTRAINT "task_events_type_check", ADD CONSTRAINT "task_events_type_check" CHECK ("type" IN ('task_created', 'status_changed', 'priority_changed', 'assignee_changed', 'reviewer_changed', 'due_date_changed', 'title_changed', 'description_changed', 'deploy_note_changed', 'review_changed', 'repository_changed', 'feature_changed', 'session_changed', 'comment_added', 'attachment_added', 'attachment_removed', 'task_deleted'));