ALTER TABLE "api_keys" DROP COLUMN "role";--> statement-breakpoint
ALTER TABLE "tasks" DROP COLUMN "assignee";--> statement-breakpoint
ALTER TABLE "tasks" DROP COLUMN "reviewer";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "role";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "notification_prefs";--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "last_digest_sent_at";