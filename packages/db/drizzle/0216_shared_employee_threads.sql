CREATE TABLE "core_assistant_thread_members" (
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"thread_id" text NOT NULL,
	"user_id" text NOT NULL,
	"message_count" integer DEFAULT 1 NOT NULL,
	"first_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_message_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_assistant_thread_members_pkey" PRIMARY KEY("org_id","thread_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "core_assistant_thread_members" ADD CONSTRAINT "core_assistant_thread_members_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "public"."core_assistant_threads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_thread_members" ADD CONSTRAINT "core_assistant_thread_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_thread_members" ADD CONSTRAINT "core_assistant_thread_members_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_assistant_thread_members_thread_idx" ON "core_assistant_thread_members" USING btree ("org_id","thread_id","last_message_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "core_assistant_threads_acts_as_updated_idx" ON "core_assistant_threads" USING btree ("org_id","acts_as","updated_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "core_assistant_threads"."acts_as" IS NOT NULL AND NOT "core_assistant_threads"."background";--> statement-breakpoint
ALTER TABLE core_assistant_thread_members ADD CONSTRAINT core_assistant_thread_members_user_org_fkey
  FOREIGN KEY (org_id, user_id) REFERENCES core_users (org_id, id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE core_assistant_thread_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_assistant_thread_members FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_assistant_thread_members USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
-- Until now only its creator wrote in a chat with an AI employee; a workflow's messages are nobody's.
-- An agent's entries show one storage at a time (core_agent_storage), so each chat is counted apart.
DO $$
DECLARE
  t record;
BEGIN
  PERFORM set_config('app.system', 'on', true);
  FOR t IN SELECT * FROM core_assistant_threads WHERE acts_as IS NOT NULL AND NOT background LOOP
    PERFORM set_config('pi.storage_key', 'assistant:' || t.id, true);
    INSERT INTO core_assistant_thread_members (org_id, thread_id, user_id, message_count, first_message_at, last_message_at)
    SELECT t.org_id, t.id, t.user_id, count(*), t.created_at, t.updated_at
    FROM core_agent_entries
    WHERE storage_key = 'assistant:' || t.id AND conversation_id = 1
      AND record LIKE '{"kind":"assistant.user",%' AND record NOT LIKE '%"type":"data-automation"%'
    HAVING count(*) > 0;
  END LOOP;
  PERFORM set_config('pi.storage_key', '', true);
  PERFORM set_config('app.system', '', true);
END $$;
--> statement-breakpoint
-- A chat with an AI employee is the team's: everyone hears it change. The rest stay their member's.
CREATE OR REPLACE FUNCTION core_assistant_threads_live() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  r core_assistant_threads%ROWTYPE := coalesce(NEW, OLD);
BEGIN
  IF r.acts_as IS NOT NULL AND NOT r.background THEN
    PERFORM core_live_topic(r.org_id, 'assistant');
  ELSE
    PERFORM core_live_topic(r.org_id, 'assistant', ARRAY[r.user_id]);
  END IF;
  RETURN NULL;
END $$;