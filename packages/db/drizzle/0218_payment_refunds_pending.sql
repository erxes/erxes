ALTER TABLE "core_payment_refunds" ADD COLUMN "kept_lines" jsonb;--> statement-breakpoint
ALTER TABLE "core_payment_refunds" DROP CONSTRAINT "core_payment_refunds_status_check";--> statement-breakpoint
ALTER TABLE "core_payment_refunds" ADD CONSTRAINT "core_payment_refunds_status_check" CHECK ("core_payment_refunds"."status" IN ('pending', 'succeeded', 'failed'));