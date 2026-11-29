CREATE TABLE "core_assistant_works" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"record_type" text NOT NULL,
	"record_id" text NOT NULL,
	"link" text,
	"record_name" text,
	"asked_by" text NOT NULL,
	"agent_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"status" text DEFAULT 'working' NOT NULL,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"question" jsonb,
	"answered_by" text,
	"result" text,
	"visible_with" text[],
	"denied" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_assistant_works_status_check" CHECK ("core_assistant_works"."status" IN ('working', 'needs_you', 'blocked', 'done', 'stopped'))
);
--> statement-breakpoint
ALTER TABLE "core_assistant_works" ADD CONSTRAINT "core_assistant_works_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "public"."core_assistant_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_works" ADD CONSTRAINT "core_assistant_works_asked_by_fkey" FOREIGN KEY ("asked_by") REFERENCES "public"."core_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_works" ADD CONSTRAINT "core_assistant_works_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "public"."core_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_works" ADD CONSTRAINT "core_assistant_works_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_assistant_works_open_key" ON "core_assistant_works" USING btree ("org_id","record_type","record_id") WHERE "core_assistant_works"."status" IN ('working', 'needs_you');--> statement-breakpoint
CREATE INDEX "core_assistant_works_record_idx" ON "core_assistant_works" USING btree ("org_id","record_type","record_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "core_assistant_works_thread_idx" ON "core_assistant_works" USING btree ("org_id","thread_id");--> statement-breakpoint
ALTER TABLE core_assistant_works ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_assistant_works FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_assistant_works USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION core_assistant_works_live() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM core_live_topic(NEW.org_id, 'timeline:' || NEW.record_type || ':' || NEW.record_id);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER core_assistant_works_live AFTER INSERT OR UPDATE ON core_assistant_works
  FOR EACH ROW EXECUTE FUNCTION core_assistant_works_live();
