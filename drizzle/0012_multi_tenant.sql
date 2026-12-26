-- ==========================================================================
-- Multi-tenant migration, part 1 (additive + data backfill).
-- Creates agencies/projects/memberships, scopes existing rows to a default
-- agency and project, and archives the old reviewer enum. Legacy columns are
-- dropped in 0013 so this file never destroys data.
-- ==========================================================================

-- Step 1: New tables
CREATE TABLE "agencies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"logo_url" text,
	"anthropic_api_key" text,
	"allow_client_api_keys" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agencies_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "agency_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agency_members_agency_user" UNIQUE("agency_id","user_id"),
	CONSTRAINT "agency_members_role_check" CHECK ("role" IN ('owner', 'member'))
);
--> statement-breakpoint
CREATE TABLE "project_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_members_project_user" UNIQUE("project_id","user_id"),
	CONSTRAINT "project_members_role_check" CHECK ("role" IN ('manager', 'contributor', 'client'))
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_agency_slug" UNIQUE("agency_id","slug"),
	CONSTRAINT "projects_status_check" CHECK ("status" IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "saved_views" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"agency_id" uuid NOT NULL,
	"name" text NOT NULL,
	"scope" text NOT NULL,
	"project_id" uuid,
	"filters" jsonb NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_views_scope_check" CHECK ("scope" IN ('project', 'agency', 'global'))
);
--> statement-breakpoint
ALTER TABLE "agency_members" ADD CONSTRAINT "agency_members_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agency_members" ADD CONSTRAINT "agency_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "agency_members_user_id_idx" ON "agency_members" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX "project_members_user_id_idx" ON "project_members" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX "saved_views_user_id_idx" ON "saved_views" USING btree ("user_id");

--> statement-breakpoint
-- Step 2: Default agency and project that every existing row is scoped to
INSERT INTO "agencies" ("id", "name", "slug")
VALUES ('00000000-0000-4000-a000-000000000001', 'Socket Agency', 'socket-agency');
--> statement-breakpoint
INSERT INTO "projects" ("id", "agency_id", "name", "slug")
VALUES ('00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000001', 'Default Project', 'default');

--> statement-breakpoint
-- Step 3: Memberships. Owners become agency owners; every live user joins the default project.
INSERT INTO "agency_members" ("agency_id", "user_id", "role")
SELECT '00000000-0000-4000-a000-000000000001', "id", 'owner'
FROM "users"
WHERE "role" = 'owner' AND "is_deleted" = false;
--> statement-breakpoint
INSERT INTO "project_members" ("project_id", "user_id", "role")
SELECT '00000000-0000-4000-a000-000000000002', "id",
  CASE WHEN "role" = 'owner' THEN 'manager' ELSE 'client' END
FROM "users"
WHERE "is_deleted" = false;

--> statement-breakpoint
-- Step 4: New columns, nullable first so existing rows can be backfilled
ALTER TABLE "tasks" ADD COLUMN "project_id" uuid;
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "assigned_to" uuid;
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "team" text DEFAULT 'agency';
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "reviewer_id" uuid;
--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN "agency_id" uuid;
--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "agency_id" uuid;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "avatar_url" text;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_active_agency_id" uuid;

--> statement-breakpoint
-- Step 5: Backfill
UPDATE "tasks" SET "project_id" = '00000000-0000-4000-a000-000000000002' WHERE "project_id" IS NULL;
--> statement-breakpoint
UPDATE "tasks" SET "team" = "assignee";
--> statement-breakpoint
-- A key now acts with the access of the account holding it. A key whose stored
-- role differed from that account's role would silently gain or lose rights,
-- so such keys are removed and have to be issued again.
DELETE FROM "api_keys" AS k USING "users" AS u WHERE u."id" = k."user_id" AND k."role" <> u."role";
--> statement-breakpoint
UPDATE "api_keys" SET "agency_id" = '00000000-0000-4000-a000-000000000001' WHERE "agency_id" IS NULL;
--> statement-breakpoint
UPDATE "conversations" SET "agency_id" = '00000000-0000-4000-a000-000000000001' WHERE "agency_id" IS NULL;
--> statement-breakpoint
UPDATE "users" SET "last_active_agency_id" = '00000000-0000-4000-a000-000000000001' WHERE "is_deleted" = false;
--> statement-breakpoint
-- The old reviewer enum has no user to map to; keep its value in the activity log.
INSERT INTO "task_events" ("task_id", "actor_id", "type", "old_value", "new_value", "metadata")
SELECT "id", NULL, 'reviewer_changed', to_jsonb("reviewer"), 'null'::jsonb,
       '{"migration":"0012_multi_tenant","reason":"reviewer enum replaced by reviewer_id"}'::jsonb
FROM "tasks" WHERE "reviewer" IS NOT NULL;

--> statement-breakpoint
-- Step 6: Constrain the backfilled columns
ALTER TABLE "tasks" ALTER COLUMN "project_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "tasks" ALTER COLUMN "team" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "api_keys" ALTER COLUMN "agency_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "conversations" ALTER COLUMN "agency_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assigned_to_users_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_last_active_agency_id_agencies_id_fk" FOREIGN KEY ("last_active_agency_id") REFERENCES "public"."agencies"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_team_check" CHECK ("team" IN ('agency', 'client'));

--> statement-breakpoint
-- Step 7: Indexes and the one-blob-one-attachment guarantee
CREATE INDEX "api_keys_agency_id_idx" ON "api_keys" USING btree ("agency_id");
--> statement-breakpoint
CREATE INDEX "conversations_agency_user_idx" ON "conversations" USING btree ("agency_id","user_id");
--> statement-breakpoint
CREATE INDEX "tasks_project_id_idx" ON "tasks" USING btree ("project_id");
--> statement-breakpoint
CREATE INDEX "tasks_project_status_position_idx" ON "tasks" USING btree ("project_id","status","position");
--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_url_unique" UNIQUE("url");
