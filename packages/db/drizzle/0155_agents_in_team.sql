DROP INDEX "core_users_org_agent_key";--> statement-breakpoint
ALTER TABLE "core_agents" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "core_agents" ADD CONSTRAINT "core_agents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_agents_user_id_key" ON "core_agents" USING btree ("user_id");--> statement-breakpoint
SELECT set_config('app.system', 'on', true);
--> statement-breakpoint
DELETE FROM core_users u
WHERE u.kind = 'agent'
  AND NOT EXISTS (SELECT 1 FROM core_assistant_threads t WHERE t.acts_as = u.id)
  AND NOT EXISTS (SELECT 1 FROM core_assistant_works w WHERE w.agent_id = u.id);
--> statement-breakpoint
UPDATE core_users SET status = 'disabled' WHERE kind = 'agent';
--> statement-breakpoint
SELECT set_config('app.system', '', true);
