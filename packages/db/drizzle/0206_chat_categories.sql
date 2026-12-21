CREATE TABLE "core_chat_categories" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"collapsed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_chat_members" ADD COLUMN "category_id" text;--> statement-breakpoint
ALTER TABLE "core_chat_categories" ADD CONSTRAINT "core_chat_categories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_categories" ADD CONSTRAINT "core_chat_categories_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_chat_categories_user_idx" ON "core_chat_categories" USING btree ("org_id","user_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "core_chat_categories_user_name_key" ON "core_chat_categories" USING btree ("org_id","user_id",lower("name"));--> statement-breakpoint
ALTER TABLE "core_chat_members" ADD CONSTRAINT "core_chat_members_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."core_chat_categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE core_chat_categories ADD CONSTRAINT core_chat_categories_user_org_fkey
  FOREIGN KEY (org_id, user_id) REFERENCES core_users (org_id, id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE core_chat_categories ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_chat_categories FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_chat_categories USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
-- A member's categories changed: their chat list (`chat`), in each of their tabs.
CREATE FUNCTION core_chat_categories_live() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM core_live_topic(s.org_id, 'chat', s.users)
    FROM (SELECT org_id, array_agg(DISTINCT user_id) AS users FROM old_rows GROUP BY org_id) s;
  ELSE
    PERFORM core_live_topic(s.org_id, 'chat', s.users)
    FROM (SELECT org_id, array_agg(DISTINCT user_id) AS users FROM new_rows GROUP BY org_id) s;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER core_chat_categories_live_insert AFTER INSERT ON core_chat_categories
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_categories_live();
--> statement-breakpoint
CREATE TRIGGER core_chat_categories_live_update AFTER UPDATE ON core_chat_categories
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_categories_live();
--> statement-breakpoint
CREATE TRIGGER core_chat_categories_live_delete AFTER DELETE ON core_chat_categories
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_categories_live();
