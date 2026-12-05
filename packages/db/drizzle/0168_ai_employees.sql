CREATE TABLE "core_agent_escalations" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"work_id" text NOT NULL,
	"agent_id" text NOT NULL,
	"asker_id" text NOT NULL,
	"permission" text NOT NULL,
	"question" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"shared_text" text,
	"note" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_agent_escalations_status_check" CHECK ("core_agent_escalations"."status" IN ('open', 'shared', 'declined', 'expired'))
);
--> statement-breakpoint
CREATE TABLE "core_agent_usage" (
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"agent_id" text NOT NULL,
	"month" date NOT NULL,
	"tokens" bigint DEFAULT 0 NOT NULL,
	"told_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_agent_usage_pkey" PRIMARY KEY("org_id","agent_id","month")
);
--> statement-breakpoint
ALTER TABLE "core_assistant_threads" ADD COLUMN "background" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "core_agents" ADD COLUMN "monthly_token_limit" integer;--> statement-breakpoint
ALTER TABLE "core_agent_escalations" ADD CONSTRAINT "core_agent_escalations_work_id_fkey" FOREIGN KEY ("work_id") REFERENCES "public"."core_assistant_works"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_escalations" ADD CONSTRAINT "core_agent_escalations_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "public"."core_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_escalations" ADD CONSTRAINT "core_agent_escalations_asker_id_fkey" FOREIGN KEY ("asker_id") REFERENCES "public"."core_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_escalations" ADD CONSTRAINT "core_agent_escalations_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "public"."core_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_escalations" ADD CONSTRAINT "core_agent_escalations_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_usage" ADD CONSTRAINT "core_agent_usage_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "public"."core_agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_usage" ADD CONSTRAINT "core_agent_usage_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_agent_escalations_open_key" ON "core_agent_escalations" USING btree ("org_id","work_id","permission") WHERE "core_agent_escalations"."status" = 'open';--> statement-breakpoint
CREATE INDEX "core_agent_escalations_work_idx" ON "core_agent_escalations" USING btree ("org_id","work_id","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "core_agents" ADD CONSTRAINT "core_agents_monthly_token_limit_check" CHECK ("core_agents"."monthly_token_limit" IS NULL OR "core_agents"."monthly_token_limit" > 0);--> statement-breakpoint
ALTER TABLE core_agent_escalations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_agent_escalations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_agent_escalations USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_agent_usage ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_agent_usage FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_agent_usage USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
SELECT set_config('app.system', 'on', true);
--> statement-breakpoint
UPDATE core_users SET kind = 'agent', plugin = NULL, off_with_plugin = false, updated_at = now()
WHERE kind = 'bot' AND id IN (SELECT user_id FROM core_agents WHERE user_id IS NOT NULL);
--> statement-breakpoint
UPDATE core_assistant_threads t SET background = true
WHERE t.id IN (SELECT thread_id FROM core_assistant_works)
OR (t.acts_as IS NOT NULL AND EXISTS (
  SELECT 1 FROM core_notes n
  WHERE n.org_id = t.org_id AND t.acts_as = ANY(n.mentions) AND t.title = left(n.body, 80)
));
--> statement-breakpoint
SELECT set_config('app.system', '', true);
