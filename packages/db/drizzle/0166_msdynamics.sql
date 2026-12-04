CREATE TABLE "core_msd_orders" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"invoice_id" text NOT NULL,
	"connection_id" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"order_no" text,
	"posted_at" timestamp with time zone,
	"error" text,
	"request" jsonb,
	"response" jsonb,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_msd_orders_status_check" CHECK ("core_msd_orders"."status" IN ('pending', 'success', 'failed')),
	CONSTRAINT "core_msd_orders_success_check" CHECK ("core_msd_orders"."status" <> 'success' or "core_msd_orders"."order_no" is not null)
);
--> statement-breakpoint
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
ALTER TABLE "core_msd_orders" ADD CONSTRAINT "core_msd_orders_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_msd_orders" ADD CONSTRAINT "core_msd_orders_invoice_fkey" FOREIGN KEY ("org_id","invoice_id") REFERENCES "public"."core_payment_invoices"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_msd_orders" ADD CONSTRAINT "core_msd_orders_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "public"."core_integration_connections"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_msd_sync_logs" ADD CONSTRAINT "core_msd_sync_logs_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_msd_orders_org_id_id_key" ON "core_msd_orders" USING btree ("org_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "core_msd_orders_invoice_key" ON "core_msd_orders" USING btree ("org_id","invoice_id");--> statement-breakpoint
CREATE INDEX "core_msd_orders_status_idx" ON "core_msd_orders" USING btree ("org_id","status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "core_msd_sync_logs_org_id_id_key" ON "core_msd_sync_logs" USING btree ("org_id","id");--> statement-breakpoint
CREATE INDEX "core_msd_sync_logs_created_idx" ON "core_msd_sync_logs" USING btree ("org_id","created_at");--> statement-breakpoint
ALTER TABLE core_msd_orders ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_msd_orders FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_msd_orders USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_msd_sync_logs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_msd_sync_logs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_msd_sync_logs USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
