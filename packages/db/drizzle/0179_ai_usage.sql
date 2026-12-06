CREATE TABLE "core_ai_usage" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"source" text NOT NULL,
	"agent_id" text,
	"plugin" text,
	"agent_key" text,
	"user_id" text,
	"conversation" text NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"response_id" text,
	"input_tokens" integer NOT NULL,
	"cache_read_tokens" integer NOT NULL,
	"cache_write_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_ai_usage_source_check" CHECK ("core_ai_usage"."source" IN ('assistant', 'agent', 'plugin_agent')),
	CONSTRAINT "core_ai_usage_ran_check" CHECK (CASE "core_ai_usage"."source"
        WHEN 'agent' THEN "core_ai_usage"."agent_id" IS NOT NULL AND "core_ai_usage"."plugin" IS NULL AND "core_ai_usage"."agent_key" IS NULL
        WHEN 'plugin_agent' THEN "core_ai_usage"."plugin" IS NOT NULL AND "core_ai_usage"."agent_key" IS NOT NULL AND "core_ai_usage"."agent_id" IS NULL
        ELSE "core_ai_usage"."user_id" IS NOT NULL AND "core_ai_usage"."agent_id" IS NULL AND "core_ai_usage"."plugin" IS NULL AND "core_ai_usage"."agent_key" IS NULL
      END)
);
--> statement-breakpoint
DROP TABLE "core_agent_usage" CASCADE;--> statement-breakpoint
ALTER TABLE "core_ai_usage" ADD CONSTRAINT "core_ai_usage_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_ai_usage_org_created_idx" ON "core_ai_usage" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE INDEX "core_ai_usage_org_agent_created_idx" ON "core_ai_usage" USING btree ("org_id","agent_id","created_at");--> statement-breakpoint
ALTER TABLE core_ai_usage ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_ai_usage FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_ai_usage USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));