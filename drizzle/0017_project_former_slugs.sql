CREATE TABLE "project_former_slugs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_former_slugs_agency_slug" UNIQUE("agency_id","slug")
);
--> statement-breakpoint
ALTER TABLE "project_former_slugs" ADD CONSTRAINT "project_former_slugs_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_former_slugs" ADD CONSTRAINT "project_former_slugs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_former_slugs_project_id_idx" ON "project_former_slugs" USING btree ("project_id");