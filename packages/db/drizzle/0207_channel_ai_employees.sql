ALTER TABLE "core_assistant_threads" DROP CONSTRAINT "core_assistant_threads_purpose_check";--> statement-breakpoint
DROP INDEX "core_chat_bridge_posts_bridge_idx";--> statement-breakpoint
ALTER TABLE "core_assistant_threads" ADD COLUMN "chat_channel_id" text;--> statement-breakpoint
ALTER TABLE "core_assistant_threads" ADD COLUMN "chat_root_message_id" text;--> statement-breakpoint
ALTER TABLE "core_chat_bridges" ADD COLUMN "asks_as" text;--> statement-breakpoint
ALTER TABLE "core_assistant_threads" ADD CONSTRAINT "core_assistant_threads_chat_channel_id_fkey" FOREIGN KEY ("chat_channel_id") REFERENCES "public"."core_chat_channels"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_threads" ADD CONSTRAINT "core_assistant_threads_chat_root_message_id_fkey" FOREIGN KEY ("chat_root_message_id") REFERENCES "public"."core_chat_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_bridges" ADD CONSTRAINT "core_chat_bridges_asks_as_fkey" FOREIGN KEY ("asks_as") REFERENCES "public"."core_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_assistant_threads_chat_root_idx" ON "core_assistant_threads" USING btree ("org_id","chat_channel_id","chat_root_message_id","acts_as") WHERE "core_assistant_threads"."chat_channel_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "core_chat_bridge_posts_bridge_external_idx" ON "core_chat_bridge_posts" USING btree ("bridge_id","external_id");--> statement-breakpoint
ALTER TABLE "core_assistant_threads" ADD CONSTRAINT "core_assistant_threads_purpose_check" CHECK ("core_assistant_threads"."purpose" IN ('member-welcome', 'work', 'workflow', 'note', 'channel'));