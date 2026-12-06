SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "core_assistant_settings" DROP CONSTRAINT "core_assistant_settings_default_provider_check";--> statement-breakpoint
ALTER TABLE "core_agents" DROP CONSTRAINT "core_agents_provider_check";--> statement-breakpoint
ALTER TABLE "core_assistant_settings" ADD CONSTRAINT "core_assistant_settings_default_provider_check" CHECK ("core_assistant_settings"."default_provider" ~ '^[a-z0-9][a-z0-9-]{0,31}$');--> statement-breakpoint
ALTER TABLE "core_agents" ADD CONSTRAINT "core_agents_provider_check" CHECK ("core_agents"."provider" IS NULL OR "core_agents"."provider" ~ '^[a-z0-9][a-z0-9-]{0,31}$');--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
