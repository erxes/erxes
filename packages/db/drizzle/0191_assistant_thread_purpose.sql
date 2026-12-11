SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "core_assistant_threads" ADD COLUMN "purpose" text;--> statement-breakpoint
ALTER TABLE "core_assistant_threads" ADD CONSTRAINT "core_assistant_threads_purpose_check" CHECK ("core_assistant_threads"."purpose" IN ('member-welcome'));--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;