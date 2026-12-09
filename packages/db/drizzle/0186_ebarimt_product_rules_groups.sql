SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE TABLE "core_ebarimt_product_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"main_product_id" text NOT NULL,
	"sub_product_id" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_ebarimt_product_groups_pair_check" CHECK ("core_ebarimt_product_groups"."main_product_id" <> "core_ebarimt_product_groups"."sub_product_id")
);
--> statement-breakpoint
CREATE TABLE "core_ebarimt_product_rules" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"title" text NOT NULL,
	"kind" text NOT NULL,
	"product_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"category_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"settings_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"tax_type" text,
	"tax_code" text,
	"tax_percent" double precision,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_ebarimt_product_rules_kind_check" CHECK ("core_ebarimt_product_rules"."kind" IN ('vat', 'ctax')),
	CONSTRAINT "core_ebarimt_product_rules_tax_check" CHECK (("core_ebarimt_product_rules"."kind" = 'vat' and "core_ebarimt_product_rules"."tax_type" is not null and "core_ebarimt_product_rules"."tax_percent" is null) or ("core_ebarimt_product_rules"."kind" = 'ctax' and "core_ebarimt_product_rules"."tax_type" is null and "core_ebarimt_product_rules"."tax_code" is null and "core_ebarimt_product_rules"."tax_percent" is not null and "core_ebarimt_product_rules"."tax_percent" >= 0 and "core_ebarimt_product_rules"."tax_percent" <= 100)),
	CONSTRAINT "core_ebarimt_product_rules_tax_type_check" CHECK ("core_ebarimt_product_rules"."tax_type" is null or "core_ebarimt_product_rules"."tax_type" IN ('VAT_ABLE', 'VAT_FREE', 'VAT_ZERO', 'NOT_SEND'))
);
--> statement-breakpoint
ALTER TABLE "core_ebarimt_product_groups" ADD CONSTRAINT "core_ebarimt_product_groups_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_ebarimt_product_groups" ADD CONSTRAINT "core_ebarimt_product_groups_main_fkey" FOREIGN KEY ("org_id","main_product_id") REFERENCES "public"."core_products"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_ebarimt_product_groups" ADD CONSTRAINT "core_ebarimt_product_groups_sub_fkey" FOREIGN KEY ("org_id","sub_product_id") REFERENCES "public"."core_products"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_ebarimt_product_rules" ADD CONSTRAINT "core_ebarimt_product_rules_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_ebarimt_product_groups_main_key" ON "core_ebarimt_product_groups" USING btree ("org_id","main_product_id");--> statement-breakpoint
CREATE INDEX "core_ebarimt_product_rules_org_idx" ON "core_ebarimt_product_rules" USING btree ("org_id","created_at");--> statement-breakpoint
ALTER TABLE core_ebarimt_product_rules ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_ebarimt_product_rules FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_ebarimt_product_rules USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_ebarimt_product_groups ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_ebarimt_product_groups FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_ebarimt_product_groups USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
-- The plugin's number for its record, and the activity's searches: by config, bill, buyer, number.
ALTER TABLE "core_payment_invoices" ADD COLUMN "reference_number" text;--> statement-breakpoint
ALTER TABLE "core_ebarimt_receipts" ADD COLUMN "reference_number" text;--> statement-breakpoint
CREATE INDEX "core_payment_invoices_number_idx" ON "core_payment_invoices" USING btree ("org_id","reference_number");--> statement-breakpoint
CREATE INDEX "core_ebarimt_receipts_settings_idx" ON "core_ebarimt_receipts" USING btree ("org_id","settings_id","created_at");--> statement-breakpoint
CREATE INDEX "core_ebarimt_receipts_bill_idx" ON "core_ebarimt_receipts" USING btree ("org_id","bill_id");--> statement-breakpoint
CREATE INDEX "core_ebarimt_receipts_customer_idx" ON "core_ebarimt_receipts" USING btree ("org_id","customer_tin");--> statement-breakpoint
CREATE INDEX "core_ebarimt_receipts_number_idx" ON "core_ebarimt_receipts" USING btree ("org_id","reference_number");--> statement-breakpoint
-- eBarimt receipts are a list views belong to.
ALTER TABLE "core_views" DROP CONSTRAINT "core_views_record_type_check";--> statement-breakpoint
ALTER TABLE "core_views" ADD CONSTRAINT "core_views_record_type_check" CHECK ("core_views"."record_type" IN ('customer', 'lead', 'company', 'company_lead', 'product', 'ebarimt_receipt') OR "core_views"."record_type" ~ '^[a-z][a-z0-9_]*:[a-z][a-z0-9_]*$');--> statement-breakpoint
-- Whether a config charges VAT and city tax, apart from their percents: 0 % is a rate, not none.
ALTER TABLE "core_ebarimt_settings" ADD COLUMN "has_vat" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "core_ebarimt_settings" ADD COLUMN "has_city_tax" boolean DEFAULT false NOT NULL;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON core_ebarimt_product_rules, core_ebarimt_product_groups TO erxes_core_system;
--> statement-breakpoint
-- Every organisation's rows, so as erxes_core_system, which row security lets through (a
-- superuser or a login with BYPASSRLS needs no role). Any other login would read no rows and copy
-- nothing, so the migration stops instead.
DO $$ BEGIN
  IF pg_has_role(current_user, 'erxes_core_system', 'SET') THEN
    SET LOCAL ROLE erxes_core_system;
  ELSIF NOT (SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'migration 0186 copies every organisation''s eBarimt rules: run it as a login that may SET ROLE erxes_core_system, or bypasses row level security';
  END IF;

  -- Each config's rules become product rules of that config, in their order.
  INSERT INTO core_ebarimt_product_rules (id, org_id, title, kind, product_ids, category_ids, settings_ids, tax_type, tax_code, created_at, updated_at)
  SELECT substr(md5(random()::text || s.id || r.n::text), 1, 17), s.org_id, s.name || ' ' || r.n, 'vat',
    ARRAY(SELECT jsonb_array_elements_text(coalesce(r.rule->'productIds', '[]'::jsonb))),
    ARRAY(SELECT jsonb_array_elements_text(coalesce(r.rule->'categoryIds', '[]'::jsonb))),
    ARRAY[s.id], r.rule->>'taxType', nullif(r.rule->>'taxCode', ''),
    s.created_at + r.n * interval '1 millisecond', now()
  FROM core_ebarimt_settings s
  CROSS JOIN LATERAL jsonb_array_elements(s.rules) WITH ORDINALITY AS r(rule, n);

  -- Seeing eBarimt receipts gets its own permission. Roles that saw them with payments.manage
  -- keep doing so, and so do API keys made with it (a key keeps its maker's permissions).
  UPDATE core_roles
  SET permissions = array_append(permissions, 'ebarimt.view'), updated_at = now()
  WHERE 'payments.manage' = ANY(permissions) AND NOT 'ebarimt.view' = ANY(permissions);

  UPDATE core_api_keys
  SET permissions = array_append(permissions, 'ebarimt.view'), updated_at = now()
  WHERE 'payments.manage' = ANY(permissions) AND NOT 'ebarimt.view' = ANY(permissions);

  -- A config charged a tax when its percent was above 0; the flags say so from now on. Only the
  -- configs the defaults got wrong change.
  UPDATE core_ebarimt_settings SET has_vat = vat_percent > 0, has_city_tax = city_tax_percent > 0
  WHERE has_vat <> (vat_percent > 0) OR has_city_tax <> (city_tax_percent > 0);

  RESET ROLE;
END $$;
--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
