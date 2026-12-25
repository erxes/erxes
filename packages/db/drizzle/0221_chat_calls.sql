CREATE TABLE "core_chat_call_people" (
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"call_id" text NOT NULL,
	"user_id" text NOT NULL,
	"state" text DEFAULT 'ringing' NOT NULL,
	"seen_at" timestamp with time zone,
	CONSTRAINT "core_chat_call_people_pkey" PRIMARY KEY("call_id","user_id"),
	CONSTRAINT "core_chat_call_people_state_check" CHECK ("core_chat_call_people"."state" IN ('ringing', 'joined', 'declined', 'left', 'missed'))
);
--> statement-breakpoint
CREATE TABLE "core_chat_calls" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"channel_id" text NOT NULL,
	"kind" text NOT NULL,
	"meeting_id" text NOT NULL,
	"started_by" text NOT NULL,
	"answered_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_chat_calls_kind_check" CHECK ("core_chat_calls"."kind" IN ('voice', 'video'))
);
--> statement-breakpoint
ALTER TABLE "core_chat_call_people" ADD CONSTRAINT "core_chat_call_people_call_id_fkey" FOREIGN KEY ("call_id") REFERENCES "public"."core_chat_calls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_call_people" ADD CONSTRAINT "core_chat_call_people_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_call_people" ADD CONSTRAINT "core_chat_call_people_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_calls" ADD CONSTRAINT "core_chat_calls_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "public"."core_chat_channels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_calls" ADD CONSTRAINT "core_chat_calls_started_by_fkey" FOREIGN KEY ("started_by") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_calls" ADD CONSTRAINT "core_chat_calls_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_chat_call_people_user_idx" ON "core_chat_call_people" USING btree ("org_id","user_id","state");--> statement-breakpoint
CREATE UNIQUE INDEX "core_chat_calls_live_key" ON "core_chat_calls" USING btree ("org_id","channel_id") WHERE "core_chat_calls"."ended_at" is null;--> statement-breakpoint
ALTER TABLE core_chat_calls ADD CONSTRAINT core_chat_calls_started_by_org_fkey
  FOREIGN KEY (org_id, started_by) REFERENCES core_users (org_id, id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE core_chat_call_people ADD CONSTRAINT core_chat_call_people_user_org_fkey
  FOREIGN KEY (org_id, user_id) REFERENCES core_users (org_id, id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE core_chat_calls ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_chat_calls FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_chat_calls USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_chat_call_people ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_chat_call_people FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_chat_call_people USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
-- A call rang someone, or someone answered, declined or left: everyone in it hears (`chat`). Signs
-- of life (`seen_at`) say nothing new, so they send nothing.
CREATE FUNCTION core_chat_call_people_live() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM core_live_topic(NEW.org_id, 'chat', (
    SELECT array_agg(user_id ORDER BY user_id) FROM core_chat_call_people WHERE call_id = NEW.call_id));
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER core_chat_call_people_live_insert AFTER INSERT ON core_chat_call_people
  FOR EACH ROW EXECUTE FUNCTION core_chat_call_people_live();
--> statement-breakpoint
CREATE TRIGGER core_chat_call_people_live_update AFTER UPDATE ON core_chat_call_people
  FOR EACH ROW WHEN (OLD.state IS DISTINCT FROM NEW.state) EXECUTE FUNCTION core_chat_call_people_live();
