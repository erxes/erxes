CREATE TABLE "core_ebarimt_itc_links" (
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"settings_id" text NOT NULL,
	"auth_url" text DEFAULT 'https://auth.itc.gov.mn/auth/realms/ITC' NOT NULL,
	"api_url" text DEFAULT 'https://api.ebarimt.mn' NOT NULL,
	"username" text NOT NULL,
	"reg_no" text DEFAULT '' NOT NULL,
	"secret_id" text NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_ebarimt_itc_links_pkey" PRIMARY KEY("org_id","settings_id")
);
--> statement-breakpoint
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "core_ebarimt_itc_links" ADD CONSTRAINT "core_ebarimt_itc_links_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_ebarimt_itc_links" ADD CONSTRAINT "core_ebarimt_itc_links_settings_fkey" FOREIGN KEY ("org_id","settings_id") REFERENCES "public"."core_ebarimt_settings"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_ebarimt_itc_links" ADD CONSTRAINT "core_ebarimt_itc_links_secret_id_fkey" FOREIGN KEY ("secret_id") REFERENCES "public"."core_secrets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;--> statement-breakpoint
CREATE TRIGGER core_ebarimt_itc_links_drop_secrets AFTER DELETE OR UPDATE OF secret_id ON core_ebarimt_itc_links
  FOR EACH ROW EXECUTE FUNCTION core_drop_secrets('secret_id');
--> statement-breakpoint
ALTER TABLE core_ebarimt_itc_links ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_ebarimt_itc_links FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_ebarimt_itc_links USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
