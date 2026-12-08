SELECT set_config('app.system', 'on', true);--> statement-breakpoint
DELETE FROM "core_integration_subscriptions" WHERE "app" = 'facebook';--> statement-breakpoint
UPDATE "core_automations" SET "status" = 'paused' WHERE "status" = 'active' AND ("definition"->'trigger'->>'app' = 'facebook' OR jsonb_path_exists("definition", 'lax $.** ? (@.action starts with "facebook.")'));--> statement-breakpoint
SELECT set_config('app.system', '', true);--> statement-breakpoint
DROP INDEX "core_integration_subscriptions_route_idx";--> statement-breakpoint
ALTER TABLE "core_integration_subscriptions" DROP COLUMN "route_key";
