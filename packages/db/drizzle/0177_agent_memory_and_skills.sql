CREATE TABLE "core_agent_memories" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"owner_kind" text NOT NULL,
	"owner_id" text NOT NULL,
	"customer_id" text,
	"key" text NOT NULL,
	"content" text NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_agent_memories_owner_kind_check" CHECK ("core_agent_memories"."owner_kind" IN ('member', 'agent', 'plugin_agent')),
	CONSTRAINT "core_agent_memories_source_check" CHECK ("core_agent_memories"."source" IN ('agent', 'member'))
);
--> statement-breakpoint
CREATE TABLE "core_agent_skills" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"owner_kind" text NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"instructions" text NOT NULL,
	"author" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_agent_skills_owner_kind_check" CHECK ("core_agent_skills"."owner_kind" IN ('org', 'member', 'agent', 'plugin_agent')),
	CONSTRAINT "core_agent_skills_author_check" CHECK ("core_agent_skills"."author" IN ('agent', 'member'))
);
--> statement-breakpoint
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "core_assistant_appearances" ADD COLUMN "memory" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "core_agents" ADD COLUMN "memory" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "core_customers" ADD CONSTRAINT "core_customers_org_id_id_uniq" UNIQUE("org_id","id");--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;--> statement-breakpoint
ALTER TABLE "core_agent_memories" ADD CONSTRAINT "core_agent_memories_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_memories" ADD CONSTRAINT "core_agent_memories_customer_id_fkey" FOREIGN KEY ("org_id","customer_id") REFERENCES "public"."core_customers"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_skills" ADD CONSTRAINT "core_agent_skills_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_agent_memories_general_uniq" ON "core_agent_memories" USING btree ("org_id","owner_kind","owner_id","key") WHERE "core_agent_memories"."customer_id" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "core_agent_memories_customer_uniq" ON "core_agent_memories" USING btree ("org_id","owner_kind","owner_id","customer_id","key") WHERE "core_agent_memories"."customer_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "core_agent_memories_owner_idx" ON "core_agent_memories" USING btree ("org_id","owner_kind","owner_id","customer_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "core_agent_skills_uniq" ON "core_agent_skills" USING btree ("org_id","owner_kind","owner_id","name");--> statement-breakpoint
ALTER TABLE core_agent_memories ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE core_agent_memories FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY core_tenant ON core_agent_memories USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));--> statement-breakpoint
ALTER TABLE core_agent_skills ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE core_agent_skills FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY core_tenant ON core_agent_skills USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
