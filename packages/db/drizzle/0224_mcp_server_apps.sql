ALTER TABLE "core_mcp_servers" ADD COLUMN "instructions" text;--> statement-breakpoint
ALTER TABLE "core_mcp_servers" ADD COLUMN "apps" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "core_mcp_servers" ADD COLUMN "refresh_lease_until" timestamp with time zone;