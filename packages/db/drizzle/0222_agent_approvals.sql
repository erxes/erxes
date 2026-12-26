CREATE TABLE "core_agent_approvals" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"plugin" text NOT NULL,
	"agent_key" text NOT NULL,
	"instance" text NOT NULL,
	"conversation" text NOT NULL,
	"asked" boolean NOT NULL,
	"procedure" text NOT NULL,
	"summary" text NOT NULL,
	"input" jsonb NOT NULL,
	"amount" bigint,
	"currency" text,
	"portal_id" text,
	"customer_id" text,
	"status" text NOT NULL,
	"reason" text,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_agent_approvals_status_check" CHECK ("core_agent_approvals"."status" IN ('waiting', 'running', 'done', 'failed', 'unknown', 'declined', 'expired', 'cancelled')),
	CONSTRAINT "core_agent_approvals_amount_check" CHECK (("core_agent_approvals"."amount" IS NULL) = ("core_agent_approvals"."currency" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "core_agent_approvals" ADD CONSTRAINT "core_agent_approvals_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_approvals" ADD CONSTRAINT "core_agent_approvals_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "public"."core_customers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_agent_approvals_conversation_idx" ON "core_agent_approvals" USING btree ("org_id","plugin","agent_key","instance","conversation","created_at");--> statement-breakpoint
CREATE INDEX "core_agent_approvals_customer_idx" ON "core_agent_approvals" USING btree ("org_id","customer_id","created_at");
--> statement-breakpoint
ALTER TABLE core_agent_approvals ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_agent_approvals FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_agent_approvals USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
