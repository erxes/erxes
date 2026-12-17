-- Two products may share a barcode (goods kept apart by unit or for the books); a product has each
-- of its barcodes once.
DROP INDEX "core_product_barcodes_org_barcode_key";--> statement-breakpoint
DROP INDEX "core_products_org_barcode_key";--> statement-breakpoint
CREATE INDEX "core_product_barcodes_org_barcode_idx" ON "core_product_barcodes" USING btree ("org_id","barcode");--> statement-breakpoint
ALTER TABLE "core_product_barcodes" ADD CONSTRAINT "core_product_barcodes_product_barcode_key" UNIQUE("product_id","barcode");