SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "core_assistant_threads" DROP CONSTRAINT "core_assistant_threads_purpose_check";--> statement-breakpoint
ALTER TABLE "core_assistant_threads" DROP COLUMN "purpose";--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;