CREATE TABLE "core_product_barcodes" (
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"product_id" text NOT NULL,
	"barcode" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "core_product_barcodes_pkey" PRIMARY KEY("product_id","position")
);
--> statement-breakpoint
ALTER TABLE "core_products" ADD COLUMN "short_name" text;--> statement-breakpoint
ALTER TABLE "core_products" ADD COLUMN "sub_units" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "core_product_barcodes" ADD CONSTRAINT "core_product_barcodes_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_product_barcodes" ADD CONSTRAINT "core_product_barcodes_product_fkey" FOREIGN KEY ("org_id","product_id") REFERENCES "public"."core_products"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_product_barcodes_org_barcode_key" ON "core_product_barcodes" USING btree ("org_id","barcode");--> statement-breakpoint
CREATE INDEX "core_products_short_name_trgm_idx" ON "core_products" USING gin ("short_name" gin_trgm_ops);--> statement-breakpoint
-- core_products.barcode stays (expand, then contract): API images from before this table read it
-- while the deploy rolls, and the API keeps it as the first barcode. A later migration drops it.
INSERT INTO "core_product_barcodes" ("org_id", "product_id", "barcode", "position")
SELECT "org_id", "id", "barcode", 0 FROM "core_products" WHERE "barcode" IS NOT NULL;--> statement-breakpoint
ALTER TABLE core_product_barcodes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_product_barcodes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_product_barcodes USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));