CREATE TABLE "core_assistant_allowances" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"user_id" text NOT NULL,
	"agent_id" text,
	"action" text NOT NULL,
	"label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "core_assistant_changes" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"thread_id" text NOT NULL,
	"user_id" text NOT NULL,
	"procedure" text NOT NULL,
	"input" jsonb NOT NULL,
	"title" text,
	"summary" text NOT NULL,
	"effect" text,
	"facts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text NOT NULL,
	"undo" jsonb,
	"outcome" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_assistant_changes_effect_check" CHECK ("core_assistant_changes"."effect" IN ('outside', 'permanent')),
	CONSTRAINT "core_assistant_changes_status_check" CHECK ("core_assistant_changes"."status" IN ('waiting', 'approved', 'declined', 'done', 'failed', 'undone'))
);
--> statement-breakpoint
ALTER TABLE "core_assistant_allowances" ADD CONSTRAINT "core_assistant_allowances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_allowances" ADD CONSTRAINT "core_assistant_allowances_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_allowances" ADD CONSTRAINT "core_assistant_allowances_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_changes" ADD CONSTRAINT "core_assistant_changes_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "public"."core_assistant_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_changes" ADD CONSTRAINT "core_assistant_changes_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_assistant_allowances_action_key" ON "core_assistant_allowances" USING btree ("org_id","user_id",coalesce("agent_id", ''),"action");--> statement-breakpoint
CREATE INDEX "core_assistant_changes_thread_idx" ON "core_assistant_changes" USING btree ("org_id","thread_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "core_assistant_changes_created_at_idx" ON "core_assistant_changes" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE core_assistant_allowances ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE core_assistant_allowances FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY core_tenant ON core_assistant_allowances USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));--> statement-breakpoint
ALTER TABLE core_assistant_changes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE core_assistant_changes FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY core_tenant ON core_assistant_changes USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
