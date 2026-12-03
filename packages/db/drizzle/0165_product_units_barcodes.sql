DROP INDEX "core_products_org_barcode_key";--> statement-breakpoint
ALTER TABLE "core_products" ADD COLUMN "short_name" text;--> statement-breakpoint
ALTER TABLE "core_products" ADD COLUMN "barcodes" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "core_products" ADD COLUMN "sub_units" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "core_products" ADD COLUMN "vendor_id" text;--> statement-breakpoint
UPDATE "core_products" SET "barcodes" = ARRAY["barcode"] WHERE "barcode" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "core_products" ADD CONSTRAINT "core_products_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "public"."core_companies"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_products_barcodes_idx" ON "core_products" USING gin ("barcodes");--> statement-breakpoint
CREATE INDEX "core_products_org_vendor_idx" ON "core_products" USING btree ("org_id","vendor_id") WHERE "core_products"."vendor_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "core_products" DROP COLUMN "barcode";
