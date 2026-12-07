ALTER TABLE "core_api_keys" ADD COLUMN "type" text DEFAULT 'api' NOT NULL;--> statement-breakpoint
ALTER TABLE "core_api_keys" ADD COLUMN "redirect_uris" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "core_api_keys" ADD CONSTRAINT "core_api_keys_type_check" CHECK ("core_api_keys"."type" IN ('api', 'oauth'));--> statement-breakpoint
ALTER TABLE "core_api_keys" ADD CONSTRAINT "core_api_keys_redirect_uris_check" CHECK ("core_api_keys"."type" = 'oauth' OR cardinality("core_api_keys"."redirect_uris") = 0);--> statement-breakpoint
ALTER TABLE "core_api_keys" ADD CONSTRAINT "core_api_keys_oauth_check" CHECK ("core_api_keys"."type" = 'api' OR ("core_api_keys"."kind" <> 'member' AND "core_api_keys"."plugin" IS NULL));