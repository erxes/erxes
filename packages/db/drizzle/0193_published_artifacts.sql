CREATE TABLE "core_published_artifacts" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"slug" text NOT NULL,
	"file_id" text NOT NULL,
	"title" text NOT NULL,
	"thread_id" text,
	"artifact_key" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_published_artifacts_slug_check" CHECK ("core_published_artifacts"."slug" ~ '^[A-Za-z0-9_-]{32}$')
);
--> statement-breakpoint
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "core_published_artifacts" ADD CONSTRAINT "core_published_artifacts_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "public"."core_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_published_artifacts" ADD CONSTRAINT "core_published_artifacts_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "public"."core_assistant_threads"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_published_artifacts" ADD CONSTRAINT "core_published_artifacts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."core_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_published_artifacts" ADD CONSTRAINT "core_published_artifacts_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;--> statement-breakpoint
CREATE UNIQUE INDEX "core_published_artifacts_slug_key" ON "core_published_artifacts" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "core_published_artifacts_file_id_key" ON "core_published_artifacts" USING btree ("file_id");--> statement-breakpoint
CREATE UNIQUE INDEX "core_published_artifacts_artifact_key" ON "core_published_artifacts" USING btree ("org_id","thread_id","artifact_key");--> statement-breakpoint
CREATE INDEX "core_published_artifacts_org_created_idx" ON "core_published_artifacts" USING btree ("org_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE core_published_artifacts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_published_artifacts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_published_artifacts USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
