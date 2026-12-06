SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "core_ebarimt_receipts" DROP CONSTRAINT "core_ebarimt_receipts_status_check";--> statement-breakpoint
DROP INDEX "core_ebarimt_receipts_pending_key";--> statement-breakpoint
CREATE UNIQUE INDEX "core_ebarimt_receipts_pending_key" ON "core_ebarimt_receipts" USING btree ("org_id","invoice_id") WHERE "core_ebarimt_receipts"."status" = 'pending' or ("core_ebarimt_receipts"."kind" = 'put' and "core_ebarimt_receipts"."status" = 'unconfirmed' and "core_ebarimt_receipts"."inactive_at" is null);--> statement-breakpoint
ALTER TABLE "core_ebarimt_receipts" ADD CONSTRAINT "core_ebarimt_receipts_status_check" CHECK ("core_ebarimt_receipts"."status" IN ('pending', 'success', 'failed', 'unconfirmed'));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;