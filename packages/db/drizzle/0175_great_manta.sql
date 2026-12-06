SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "core_payment_invoices" ADD COLUMN "method_split" jsonb;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;