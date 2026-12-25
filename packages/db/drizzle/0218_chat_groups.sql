ALTER TABLE "core_chat_channels" DROP CONSTRAINT "core_chat_channels_shape_check";--> statement-breakpoint
ALTER TABLE "core_chat_channels" ADD COLUMN "photo_file_id" text;--> statement-breakpoint
ALTER TABLE "core_chat_members" ADD COLUMN "marked_unread" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "core_chat_members" ADD COLUMN "muted_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "core_chat_members" ADD COLUMN "cleared_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "core_chat_messages" ADD COLUMN "reply_to_id" text;--> statement-breakpoint
ALTER TABLE "core_chat_messages" ADD COLUMN "voice" jsonb;--> statement-breakpoint
ALTER TABLE "core_chat_messages" ADD CONSTRAINT "core_chat_messages_reply_to_id_fkey" FOREIGN KEY ("reply_to_id") REFERENCES "public"."core_chat_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_chat_messages_reply_to_idx" ON "core_chat_messages" USING btree ("org_id","reply_to_id") WHERE "core_chat_messages"."reply_to_id" is not null;--> statement-breakpoint
ALTER TABLE "core_chat_channels" ADD CONSTRAINT "core_chat_channels_shape_check" CHECK (("core_chat_channels"."kind" = 'channel' AND "core_chat_channels"."name" IS NOT NULL AND "core_chat_channels"."direct_key" IS NULL)
        OR ("core_chat_channels"."kind" <> 'channel' AND "core_chat_channels"."visibility" = 'private' AND NOT "core_chat_channels"."is_default"
          AND ("core_chat_channels"."kind" = 'group' OR "core_chat_channels"."direct_key" IS NOT NULL)));