-- Take locks in the same order as product edits.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
DROP INDEX "core_products_org_barcode_key";--> statement-breakpoint
DROP INDEX "core_product_barcodes_org_barcode_key";--> statement-breakpoint
CREATE INDEX "core_product_barcodes_org_barcode_idx" ON "core_product_barcodes" USING btree ("org_id","barcode");--> statement-breakpoint
ALTER TABLE "core_product_barcodes" ADD CONSTRAINT "core_product_barcodes_product_barcode_key" UNIQUE("product_id","barcode");--> statement-breakpoint
SET LOCAL lock_timeout = DEFAULT;
