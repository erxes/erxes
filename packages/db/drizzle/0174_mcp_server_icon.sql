SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "core_mcp_servers" ADD COLUMN "icon_url" text;--> statement-breakpoint
SET LOCAL lock_timeout TO DEFAULT;
