SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "core_users" ADD COLUMN "appearance" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;