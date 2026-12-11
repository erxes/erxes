ALTER TABLE "core_organizations" ADD COLUMN "purge_at" timestamp with time zone;--> statement-breakpoint
-- Workspaces deleted before the restore window were meant to go at once.
SELECT set_config('app.system', 'on', true);--> statement-breakpoint
UPDATE "core_organizations" SET "purge_at" = "deleted_at" WHERE "deleted_at" IS NOT NULL;--> statement-breakpoint
SELECT set_config('app.system', '', true);
