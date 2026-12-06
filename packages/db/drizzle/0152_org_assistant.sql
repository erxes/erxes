ALTER TABLE "core_users" ADD COLUMN "kind" text DEFAULT 'member' NOT NULL;--> statement-breakpoint
ALTER TABLE "core_assistant_threads" ADD COLUMN "acts_as" text;--> statement-breakpoint
ALTER TABLE "core_assistant_threads" ADD CONSTRAINT "core_assistant_threads_acts_as_fkey" FOREIGN KEY ("acts_as") REFERENCES "public"."core_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_users_org_agent_key" ON "core_users" USING btree ("org_id") WHERE "core_users"."kind" = 'agent';--> statement-breakpoint
ALTER TABLE "core_users" ADD CONSTRAINT "core_users_kind_check" CHECK ("core_users"."kind" IN ('member', 'agent'));--> statement-breakpoint
ALTER TABLE "core_users" ADD CONSTRAINT "core_users_agent_check" CHECK ("core_users"."kind" = 'member' OR (NOT "core_users"."can_sign_in" AND "core_users"."role" <> 'owner'));--> statement-breakpoint
SELECT set_config('app.system', 'on', true);
--> statement-breakpoint
INSERT INTO core_users (id, org_id, full_name, first_name, can_sign_in, role, status, kind)
SELECT substr(md5(random()::text || o.id || 'agent'), 1, 17), o.id, 'Org assistant', 'Org assistant', false, 'member', 'active', 'agent'
FROM core_organizations o
WHERE EXISTS (SELECT 1 FROM core_roles r WHERE r.org_id = o.id AND r.key = 'member');
--> statement-breakpoint
SELECT set_config('app.system', '', true);
