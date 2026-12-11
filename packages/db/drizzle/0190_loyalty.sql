CREATE TABLE "core_loyalty_balances" (
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"program_id" text NOT NULL,
	"owner_type" text NOT NULL,
	"owner_id" text NOT NULL,
	"balance" bigint DEFAULT 0 NOT NULL,
	"earned_lifetime" bigint DEFAULT 0 NOT NULL,
	"tier" text,
	"last_activity_at" timestamp with time zone,
	"daily_checked_at" timestamp with time zone,
	CONSTRAINT "core_loyalty_balances_pkey" PRIMARY KEY("org_id","owner_type","owner_id","program_id"),
	CONSTRAINT "core_loyalty_balances_owner_type_check" CHECK ("core_loyalty_balances"."owner_type" IN ('customer', 'company')),
	CONSTRAINT "core_loyalty_balances_earned_check" CHECK ("core_loyalty_balances"."earned_lifetime" >= 0)
);
--> statement-breakpoint
CREATE TABLE "core_loyalty_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"program_id" text NOT NULL,
	"owner_type" text NOT NULL,
	"owner_id" text NOT NULL,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"expires_at" timestamp with time zone,
	"reverses_id" text,
	"source" text NOT NULL,
	"dedupe_key" text,
	"target_type" text,
	"target_id" text,
	"note" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_loyalty_entries_org_id_id_key" UNIQUE("org_id","id"),
	CONSTRAINT "core_loyalty_entries_owner_type_check" CHECK ("core_loyalty_entries"."owner_type" IN ('customer', 'company')),
	CONSTRAINT "core_loyalty_entries_kind_check" CHECK ("core_loyalty_entries"."kind" IN ('earn', 'spend', 'reverse', 'adjust', 'expire', 'merge')),
	CONSTRAINT "core_loyalty_entries_amount_check" CHECK (CASE "core_loyalty_entries"."kind" WHEN 'earn' THEN "core_loyalty_entries"."amount" > 0 WHEN 'spend' THEN "core_loyalty_entries"."amount" < 0 WHEN 'expire' THEN "core_loyalty_entries"."amount" < 0 WHEN 'merge' THEN "core_loyalty_entries"."amount" = 0 ELSE "core_loyalty_entries"."amount" <> 0 END),
	CONSTRAINT "core_loyalty_entries_expires_check" CHECK ("core_loyalty_entries"."expires_at" IS NULL OR "core_loyalty_entries"."kind" = 'earn'),
	CONSTRAINT "core_loyalty_entries_reverses_check" CHECK (("core_loyalty_entries"."kind" = 'reverse') = ("core_loyalty_entries"."reverses_id" IS NOT NULL)),
	CONSTRAINT "core_loyalty_entries_dedupe_check" CHECK (CASE "core_loyalty_entries"."kind" WHEN 'adjust' THEN true WHEN 'expire' THEN "core_loyalty_entries"."dedupe_key" IS NULL WHEN 'merge' THEN "core_loyalty_entries"."dedupe_key" IS NULL ELSE "core_loyalty_entries"."dedupe_key" IS NOT NULL END),
	CONSTRAINT "core_loyalty_entries_target_check" CHECK (("core_loyalty_entries"."target_type" IS NULL) = ("core_loyalty_entries"."target_id" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "core_loyalty_programs" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"name" text NOT NULL,
	"point_value" integer NOT NULL,
	"plugins" text[] DEFAULT '{}'::text[] NOT NULL,
	"expiry_months" integer,
	"tiers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tier_window_months" integer,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_loyalty_programs_org_id_id_key" UNIQUE("org_id","id"),
	CONSTRAINT "core_loyalty_programs_point_value_check" CHECK ("core_loyalty_programs"."point_value" > 0),
	CONSTRAINT "core_loyalty_programs_months_check" CHECK (coalesce("core_loyalty_programs"."expiry_months", 1) > 0 AND coalesce("core_loyalty_programs"."tier_window_months", 1) > 0)
);
--> statement-breakpoint
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "core_payment_invoices" DROP CONSTRAINT "core_payment_invoices_method_check";--> statement-breakpoint
ALTER TABLE "core_payment_refunds" DROP CONSTRAINT "core_payment_refunds_amount_check";--> statement-breakpoint
ALTER TABLE "core_payment_invoices" ADD COLUMN "points_amount" bigint;--> statement-breakpoint
ALTER TABLE "core_payment_refunds" ADD COLUMN "points_amount" bigint;--> statement-breakpoint
ALTER TABLE "core_ebarimt_settings" ADD COLUMN "points_as" text DEFAULT 'payment' NOT NULL;--> statement-breakpoint
ALTER TABLE "core_loyalty_balances" ADD CONSTRAINT "core_loyalty_balances_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_loyalty_balances" ADD CONSTRAINT "core_loyalty_balances_program_fkey" FOREIGN KEY ("org_id","program_id") REFERENCES "public"."core_loyalty_programs"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_loyalty_entries" ADD CONSTRAINT "core_loyalty_entries_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_loyalty_entries" ADD CONSTRAINT "core_loyalty_entries_program_fkey" FOREIGN KEY ("org_id","program_id") REFERENCES "public"."core_loyalty_programs"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_loyalty_entries" ADD CONSTRAINT "core_loyalty_entries_reverses_fkey" FOREIGN KEY ("org_id","reverses_id") REFERENCES "public"."core_loyalty_entries"("org_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_loyalty_programs" ADD CONSTRAINT "core_loyalty_programs_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_loyalty_balances_org_program_idx" ON "core_loyalty_balances" USING btree ("org_id","program_id");--> statement-breakpoint
CREATE UNIQUE INDEX "core_loyalty_entries_dedupe_key" ON "core_loyalty_entries" USING btree ("org_id","source","dedupe_key") WHERE "core_loyalty_entries"."dedupe_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "core_loyalty_entries_org_owner_idx" ON "core_loyalty_entries" USING btree ("org_id","owner_type","owner_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "core_loyalty_entries_org_target_idx" ON "core_loyalty_entries" USING btree ("org_id","target_type","target_id") WHERE "core_loyalty_entries"."target_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "core_loyalty_entries_org_reverses_idx" ON "core_loyalty_entries" USING btree ("org_id","reverses_id") WHERE "core_loyalty_entries"."reverses_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "core_loyalty_entries_expires_idx" ON "core_loyalty_entries" USING btree ("org_id","expires_at") WHERE "core_loyalty_entries"."expires_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "core_loyalty_programs_org_created_idx" ON "core_loyalty_programs" USING btree ("org_id","created_at");--> statement-breakpoint
ALTER TABLE "core_payment_invoices" ADD CONSTRAINT "core_payment_invoices_points_check" CHECK (("core_payment_invoices"."points_amount" IS NULL OR ("core_payment_invoices"."points_amount" > 0 AND "core_payment_invoices"."points_amount" <= "core_payment_invoices"."amount")) AND ("core_payment_invoices"."method" = 'points') = ("core_payment_invoices"."points_amount" IS NOT NULL AND "core_payment_invoices"."points_amount" = "core_payment_invoices"."amount"));--> statement-breakpoint
ALTER TABLE "core_payment_invoices" ADD CONSTRAINT "core_payment_invoices_method_check" CHECK ("core_payment_invoices"."method" IN ('gateway', 'cash', 'card', 'transfer', 'points'));--> statement-breakpoint
ALTER TABLE "core_payment_refunds" ADD CONSTRAINT "core_payment_refunds_amount_check" CHECK ("core_payment_refunds"."amount" >= 0 AND ("core_payment_refunds"."points_amount" IS NULL OR "core_payment_refunds"."points_amount" > 0) AND ("core_payment_refunds"."amount" > 0 OR "core_payment_refunds"."points_amount" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "core_ebarimt_settings" ADD CONSTRAINT "core_ebarimt_settings_points_as_check" CHECK ("core_ebarimt_settings"."points_as" IN ('payment', 'discount'));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;--> statement-breakpoint
ALTER TABLE core_loyalty_programs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_loyalty_programs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_loyalty_programs USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_loyalty_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_loyalty_entries FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_loyalty_entries USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_loyalty_balances ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_loyalty_balances FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_loyalty_balances USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
-- The ledger is append-only. The one change an entry takes is a merge moving it to the owner the
-- merged one joined (its owner columns, nothing else). Rows go only with their organisation: its
-- cascade once the organisation's row is gone, or core_purge_organization, which deletes under
-- core.audit_prune as it does the audit log's.
CREATE OR REPLACE FUNCTION core_loyalty_entries_protect() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - 'owner_type' - 'owner_id') = (to_jsonb(OLD) - 'owner_type' - 'owner_id') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'core_loyalty_entries is append-only: only a merge moves an entry to another owner';
  END IF;
  IF current_setting('core.audit_prune', true) = 'on'
     OR NOT EXISTS (SELECT 1 FROM core_organizations WHERE id = OLD.org_id) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'core_loyalty_entries is append-only: entries go only with their organisation';
END $$;
--> statement-breakpoint
CREATE TRIGGER core_loyalty_entries_append_only BEFORE UPDATE OR DELETE ON core_loyalty_entries
  FOR EACH ROW EXECUTE FUNCTION core_loyalty_entries_protect();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION core_loyalty_entries_no_truncate() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'core_loyalty_entries is append-only';
END $$;
--> statement-breakpoint
CREATE TRIGGER core_loyalty_entries_no_truncate BEFORE TRUNCATE ON core_loyalty_entries
  FOR EACH STATEMENT EXECUTE FUNCTION core_loyalty_entries_no_truncate();
--> statement-breakpoint
-- The built-in Member role sees customers' and companies' points, as a new organisation's does.
SELECT set_config('app.system', 'on', true);
--> statement-breakpoint
UPDATE core_roles SET permissions = array_append(permissions, 'loyalty.view')
WHERE key = 'member' AND builtin AND NOT ('loyalty.view' = ANY (permissions));
--> statement-breakpoint
SELECT set_config('app.system', '', true);