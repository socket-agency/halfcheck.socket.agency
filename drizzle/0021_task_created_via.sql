ALTER TABLE "tasks" ADD COLUMN "created_via" text;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_via_check" CHECK ("created_via" IN ('person', 'agent'));