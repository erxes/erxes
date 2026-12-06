ALTER TABLE "core_customer_accounts" ADD COLUMN "password_hash" text;--> statement-breakpoint
ALTER TABLE "core_customer_codes" ADD COLUMN "password_hash" text;--> statement-breakpoint
ALTER TABLE "core_portals" ADD COLUMN "password_sign_in" boolean DEFAULT false NOT NULL;