CREATE TABLE "core_agent_files" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"agent_id" text,
	"user_id" text,
	"thread_id" text,
	"path" text NOT NULL,
	"file_id" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"summary" text,
	"written_by_subagent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_agent_files_owner_check" CHECK (("core_agent_files"."agent_id" IS NOT NULL AND "core_agent_files"."user_id" IS NULL) OR ("core_agent_files"."agent_id" IS NULL AND "core_agent_files"."user_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "core_assistant_subagents" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"user_id" text NOT NULL,
	"acts_as" text,
	"thread_id" text NOT NULL,
	"conversation_id" integer NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'working' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_assistant_subagents_status_check" CHECK ("core_assistant_subagents"."status" IN ('working', 'done', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "core_agent_files" ADD CONSTRAINT "core_agent_files_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "public"."core_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_files" ADD CONSTRAINT "core_agent_files_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_files" ADD CONSTRAINT "core_agent_files_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "public"."core_assistant_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_files" ADD CONSTRAINT "core_agent_files_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "public"."core_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_agent_files" ADD CONSTRAINT "core_agent_files_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_subagents" ADD CONSTRAINT "core_assistant_subagents_acts_as_fkey" FOREIGN KEY ("acts_as") REFERENCES "public"."core_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_subagents" ADD CONSTRAINT "core_assistant_subagents_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "public"."core_assistant_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_subagents" ADD CONSTRAINT "core_assistant_subagents_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_agent_files_agent_path_key" ON "core_agent_files" USING btree ("org_id","agent_id","path") WHERE "core_agent_files"."thread_id" IS NULL AND "core_agent_files"."agent_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "core_agent_files_user_path_key" ON "core_agent_files" USING btree ("org_id","user_id","path") WHERE "core_agent_files"."thread_id" IS NULL AND "core_agent_files"."user_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "core_agent_files_thread_path_key" ON "core_agent_files" USING btree ("org_id","thread_id","path") WHERE "core_agent_files"."thread_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "core_agent_files_agent_idx" ON "core_agent_files" USING btree ("org_id","agent_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "core_agent_files_user_idx" ON "core_agent_files" USING btree ("org_id","user_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "core_agent_files_file_idx" ON "core_agent_files" USING btree ("file_id");--> statement-breakpoint
CREATE INDEX "core_assistant_subagents_user_idx" ON "core_assistant_subagents" USING btree ("org_id","user_id","status","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "core_assistant_subagents_conversation_key" ON "core_assistant_subagents" USING btree ("org_id","thread_id","conversation_id");--> statement-breakpoint
ALTER TABLE "core_agent_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_agent_files" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY core_tenant ON "core_agent_files" USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));--> statement-breakpoint
ALTER TABLE "core_assistant_subagents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_assistant_subagents" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY core_tenant ON "core_assistant_subagents" USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));