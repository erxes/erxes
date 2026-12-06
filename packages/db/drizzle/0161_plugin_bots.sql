ALTER TABLE "core_users" DROP CONSTRAINT "core_users_kind_check";--> statement-breakpoint
ALTER TABLE "core_users" ADD COLUMN "plugin" text;--> statement-breakpoint
ALTER TABLE "core_users" ADD COLUMN "off_with_plugin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "core_users" ADD CONSTRAINT "core_users_plugin_fkey" FOREIGN KEY ("plugin") REFERENCES "public"."core_plugins"("name") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_users_org_plugin_idx" ON "core_users" USING btree ("org_id","plugin") WHERE "core_users"."plugin" is not null;--> statement-breakpoint
ALTER TABLE "core_users" ADD CONSTRAINT "core_users_bot_check" CHECK (("core_users"."kind" = 'bot') = ("core_users"."plugin" IS NOT NULL) AND ("core_users"."kind" <> 'bot' OR "core_users"."role" = 'member') AND (NOT "core_users"."off_with_plugin" OR ("core_users"."kind" = 'bot' AND "core_users"."status" = 'disabled')));--> statement-breakpoint
ALTER TABLE "core_users" ADD CONSTRAINT "core_users_kind_check" CHECK ("core_users"."kind" IN ('member', 'agent', 'bot'));