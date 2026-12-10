SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "core_companies" ADD COLUMN "registration_number" text;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
