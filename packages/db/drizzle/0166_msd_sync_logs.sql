CREATE TABLE "core_msd_sync_logs" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"kind" text NOT NULL,
	"action" text NOT NULL,
	"done" integer NOT NULL,
	"failed" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_msd_sync_logs_kind_check" CHECK ("core_msd_sync_logs"."kind" IN ('products', 'categories', 'prices', 'customers')),
	CONSTRAINT "core_msd_sync_logs_action_check" CHECK ("core_msd_sync_logs"."action" IN ('create', 'update', 'delete'))
);
--> statement-breakpoint
ALTER TABLE "core_msd_sync_logs" ADD CONSTRAINT "core_msd_sync_logs_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_msd_sync_logs_org_id_id_key" ON "core_msd_sync_logs" USING btree ("org_id","id");--> statement-breakpoint
CREATE INDEX "core_msd_sync_logs_created_idx" ON "core_msd_sync_logs" USING btree ("org_id","created_at");--> statement-breakpoint
ALTER TABLE core_msd_sync_logs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_msd_sync_logs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_msd_sync_logs USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
