CREATE TABLE "core_ebarimt_purchase_links" (
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"settings_id" text NOT NULL,
	"auth_url" text DEFAULT 'https://auth.itc.gov.mn/auth/realms/ITC' NOT NULL,
	"api_url" text DEFAULT 'https://api.ebarimt.mn' NOT NULL,
	"username" text NOT NULL,
	"reg_no" text DEFAULT '' NOT NULL,
	"secret_id" text NOT NULL,
	"fetch_status" text,
	"fetch_from" date,
	"fetch_to" date,
	"fetch_count" integer DEFAULT 0 NOT NULL,
	"fetch_error" text,
	"fetch_started_at" timestamp with time zone,
	"fetched_at" timestamp with time zone,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_ebarimt_purchase_links_pkey" PRIMARY KEY("org_id","settings_id"),
	CONSTRAINT "core_ebarimt_purchase_links_fetch_status_check" CHECK ("core_ebarimt_purchase_links"."fetch_status" IN ('running', 'done', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "core_ebarimt_purchases" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"settings_id" text NOT NULL,
	"bill_id" text NOT NULL,
	"bill_date" timestamp with time zone NOT NULL,
	"seller_reg_no" text NOT NULL,
	"seller_name" text NOT NULL,
	"buyer_reg_no" text NOT NULL,
	"total_amount" bigint NOT NULL,
	"total_vat" bigint NOT NULL,
	"total_city_tax" bigint NOT NULL,
	"net_amount" bigint NOT NULL,
	"from_type" text NOT NULL,
	"receipt_type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "core_ebarimt_purchase_links" ADD CONSTRAINT "core_ebarimt_purchase_links_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_ebarimt_purchase_links" ADD CONSTRAINT "core_ebarimt_purchase_links_settings_fkey" FOREIGN KEY ("org_id","settings_id") REFERENCES "public"."core_ebarimt_settings"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_ebarimt_purchase_links" ADD CONSTRAINT "core_ebarimt_purchase_links_secret_id_fkey" FOREIGN KEY ("secret_id") REFERENCES "public"."core_secrets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_ebarimt_purchases" ADD CONSTRAINT "core_ebarimt_purchases_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_ebarimt_purchases" ADD CONSTRAINT "core_ebarimt_purchases_settings_fkey" FOREIGN KEY ("org_id","settings_id") REFERENCES "public"."core_ebarimt_settings"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;--> statement-breakpoint
CREATE UNIQUE INDEX "core_ebarimt_purchases_bill_key" ON "core_ebarimt_purchases" USING btree ("org_id","settings_id","bill_id");--> statement-breakpoint
CREATE INDEX "core_ebarimt_purchases_date_idx" ON "core_ebarimt_purchases" USING btree ("org_id","settings_id","bill_date");--> statement-breakpoint
CREATE TRIGGER core_ebarimt_purchase_links_drop_secrets AFTER DELETE OR UPDATE OF secret_id ON core_ebarimt_purchase_links
  FOR EACH ROW EXECUTE FUNCTION core_drop_secrets('secret_id');
--> statement-breakpoint
ALTER TABLE core_ebarimt_purchase_links ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_ebarimt_purchase_links FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_ebarimt_purchase_links USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_ebarimt_purchases ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_ebarimt_purchases FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_ebarimt_purchases USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));