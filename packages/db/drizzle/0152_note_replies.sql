ALTER TABLE "core_notes" ADD COLUMN "reply_to" text;--> statement-breakpoint
ALTER TABLE "core_notes" ADD CONSTRAINT "core_notes_reply_to_fkey" FOREIGN KEY ("reply_to") REFERENCES "public"."core_notes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_notes_reply_to_idx" ON "core_notes" USING btree ("org_id","reply_to");--> statement-breakpoint
ALTER TABLE "core_notes" ADD COLUMN "visible_with" text[];--> statement-breakpoint
ALTER TABLE "core_notes" ADD COLUMN "denied" jsonb;