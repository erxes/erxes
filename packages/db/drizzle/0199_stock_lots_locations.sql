CREATE TABLE "core_stock_balances" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"product_id" text NOT NULL,
	"branch_id" text,
	"department_id" text,
	"location_id" text,
	"lot_id" text,
	"count" double precision DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_stock_balances_org_spot_key" UNIQUE NULLS NOT DISTINCT("org_id","product_id","branch_id","department_id","location_id","lot_id")
);
--> statement-breakpoint
CREATE TABLE "core_stock_locations" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"branch_id" text,
	"department_id" text,
	"name" text NOT NULL,
	"code" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "core_stock_locations_org_place_name_key" UNIQUE NULLS NOT DISTINCT("org_id","branch_id","department_id","name"),
	CONSTRAINT "core_stock_locations_org_code_key" UNIQUE("org_id","code")
);
--> statement-breakpoint
CREATE TABLE "core_stock_lots" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"product_id" text NOT NULL,
	"number" text NOT NULL,
	"expires_on" date,
	"made_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_stock_lots_org_product_number_key" UNIQUE("org_id","product_id","number")
);
--> statement-breakpoint
ALTER TABLE "core_products" ADD COLUMN "stock_tracking" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "core_stock_moves" ADD COLUMN "location_id" text;--> statement-breakpoint
ALTER TABLE "core_stock_moves" ADD COLUMN "lot_id" text;--> statement-breakpoint
ALTER TABLE "core_stock_balances" ADD CONSTRAINT "core_stock_balances_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_stock_balances" ADD CONSTRAINT "core_stock_balances_product_fkey" FOREIGN KEY ("org_id","product_id") REFERENCES "public"."core_products"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_stock_balances" ADD CONSTRAINT "core_stock_balances_location_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."core_stock_locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_stock_balances" ADD CONSTRAINT "core_stock_balances_lot_fkey" FOREIGN KEY ("lot_id") REFERENCES "public"."core_stock_lots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_stock_locations" ADD CONSTRAINT "core_stock_locations_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_stock_lots" ADD CONSTRAINT "core_stock_lots_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_stock_lots" ADD CONSTRAINT "core_stock_lots_product_fkey" FOREIGN KEY ("org_id","product_id") REFERENCES "public"."core_products"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_stock_balances_org_lot_idx" ON "core_stock_balances" USING btree ("org_id","lot_id");--> statement-breakpoint
CREATE INDEX "core_stock_balances_org_location_idx" ON "core_stock_balances" USING btree ("org_id","location_id");--> statement-breakpoint
CREATE INDEX "core_stock_lots_org_expires_idx" ON "core_stock_lots" USING btree ("org_id","expires_on");--> statement-breakpoint
ALTER TABLE "core_stock_moves" ADD CONSTRAINT "core_stock_moves_location_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."core_stock_locations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_stock_moves" ADD CONSTRAINT "core_stock_moves_lot_fkey" FOREIGN KEY ("lot_id") REFERENCES "public"."core_stock_lots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_products" ADD CONSTRAINT "core_products_stock_tracking_check" CHECK ("core_products"."stock_tracking" IN ('none', 'lot', 'serial'));--> statement-breakpoint
ALTER TABLE core_stock_locations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_stock_locations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_stock_locations USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_stock_lots ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_stock_lots FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_stock_lots USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_stock_balances ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_stock_balances FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_stock_balances USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
-- Every balance is the sum of its moves: what no move explains yet (set before core kept moves)
-- becomes one opening document per organisation.
CREATE TEMP TABLE stock_opening ON COMMIT DROP AS
SELECT i.org_id, i.product_id, i.branch_id, i.department_id,
  coalesce(i.remainder, 0) - coalesce(m.count, 0) AS count,
  coalesce(i.cost, 0) - coalesce(m.cost, 0) AS cost,
  coalesce(i.soon_in, 0) - coalesce(m.soon_in, 0) AS soon_in,
  coalesce(i.soon_out, 0) - coalesce(m.soon_out, 0) AS soon_out
FROM core_product_inventories i
LEFT JOIN (
  SELECT org_id, product_id, branch_id, department_id,
    sum(count) AS count, sum(cost) AS cost, sum(soon_in) AS soon_in, sum(soon_out) AS soon_out
  FROM core_stock_moves
  GROUP BY org_id, product_id, branch_id, department_id
) m ON m.org_id = i.org_id AND m.product_id = i.product_id
  AND m.branch_id IS NOT DISTINCT FROM i.branch_id
  AND m.department_id IS NOT DISTINCT FROM i.department_id;
--> statement-breakpoint
DELETE FROM stock_opening WHERE count = 0 AND cost = 0 AND soon_in = 0 AND soon_out = 0;
--> statement-breakpoint
INSERT INTO core_stock_documents (id, org_id, source, doc_type, doc_id, version)
SELECT substr(md5(random()::text || o.org_id), 1, 17), o.org_id, 'core', 'opening', 'opening', 0
FROM (SELECT DISTINCT org_id FROM stock_opening) o
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO core_stock_moves (id, org_id, document_id, product_id, branch_id, department_id, count, cost, soon_in, soon_out, date)
SELECT substr(md5(random()::text || s.org_id || s.product_id || coalesce(s.branch_id, '') || coalesce(s.department_id, '')), 1, 17),
  s.org_id, d.id, s.product_id, s.branch_id, s.department_id, s.count, s.cost, s.soon_in, s.soon_out, now()
FROM stock_opening s
JOIN core_stock_documents d ON d.org_id = s.org_id AND d.source = 'core' AND d.doc_type = 'opening' AND d.doc_id = 'opening';
--> statement-breakpoint
INSERT INTO core_stock_balances (id, org_id, product_id, branch_id, department_id, count)
SELECT substr(md5(random()::text || org_id || product_id || coalesce(branch_id, '') || coalesce(department_id, '')), 1, 17),
  org_id, product_id, branch_id, department_id, sum(count)
FROM core_stock_moves
GROUP BY org_id, product_id, branch_id, department_id;
