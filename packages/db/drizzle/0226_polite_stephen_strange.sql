ALTER TABLE "core_chat_messages" ADD COLUMN "automation_id" text;--> statement-breakpoint
ALTER TABLE "core_chat_messages" ADD COLUMN "automation_name" text;--> statement-breakpoint
ALTER TABLE "core_chat_messages" ADD CONSTRAINT "core_chat_messages_automation_id_fkey" FOREIGN KEY ("automation_id") REFERENCES "public"."core_automations"("id") ON DELETE set null ON UPDATE no action;