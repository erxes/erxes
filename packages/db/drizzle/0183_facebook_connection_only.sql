SET LOCAL lock_timeout = '5s';--> statement-breakpoint
SELECT set_config('app.system', 'on', true);--> statement-breakpoint
DELETE FROM "core_integration_subscriptions" WHERE "app" = 'facebook';--> statement-breakpoint
UPDATE "core_automations" SET "status" = 'paused' WHERE "status" = 'active' AND ("definition"->'trigger'->>'app' = 'facebook' OR jsonb_path_exists("definition", 'lax $.** ? (@.type == "action" && @.action starts with "facebook.")'));--> statement-breakpoint
SELECT set_config('app.system', '', true);--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
