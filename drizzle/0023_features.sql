CREATE TABLE "features" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "feature_id" uuid;--> statement-breakpoint
ALTER TABLE "features" ADD CONSTRAINT "features_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "features_project_name" ON "features" USING btree ("project_id",lower("name"));--> statement-breakpoint
CREATE INDEX "features_project_id_idx" ON "features" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_feature_id_features_id_fk" FOREIGN KEY ("feature_id") REFERENCES "public"."features"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tasks_feature_id_idx" ON "tasks" USING btree ("feature_id");--> statement-breakpoint
ALTER TABLE "task_events" DROP CONSTRAINT "task_events_type_check", ADD CONSTRAINT "task_events_type_check" CHECK ("type" IN ('task_created', 'status_changed', 'priority_changed', 'assignee_changed', 'reviewer_changed', 'due_date_changed', 'title_changed', 'description_changed', 'deploy_note_changed', 'review_changed', 'repository_changed', 'feature_changed', 'comment_added', 'attachment_added', 'attachment_removed', 'task_deleted'));