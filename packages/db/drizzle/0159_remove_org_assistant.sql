ALTER TABLE "core_assistant_works" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "core_assistant_works" CASCADE;--> statement-breakpoint
DROP FUNCTION core_assistant_works_live();--> statement-breakpoint
SELECT set_config('app.system', 'on', true);
--> statement-breakpoint
DELETE FROM core_activities WHERE id IN (SELECT id FROM core_notes WHERE reply_to IS NOT NULL);
--> statement-breakpoint
DELETE FROM core_assistant_threads WHERE acts_as IS NOT NULL;
--> statement-breakpoint
UPDATE core_agents SET user_id = NULL WHERE user_id IS NOT NULL;
--> statement-breakpoint
DO $$
DECLARE agent_id text;
BEGIN
  FOR agent_id IN SELECT id FROM core_users WHERE kind = 'agent' LOOP
    BEGIN
      DELETE FROM core_users WHERE id = agent_id;
    EXCEPTION WHEN foreign_key_violation THEN
      UPDATE core_users SET status = 'disabled' WHERE id = agent_id;
    END;
  END LOOP;
END $$;
--> statement-breakpoint
SELECT set_config('app.system', '', true);
--> statement-breakpoint
ALTER TABLE "core_users" DROP CONSTRAINT "core_users_kind_check";--> statement-breakpoint
ALTER TABLE "core_users" DROP CONSTRAINT "core_users_agent_check";--> statement-breakpoint
ALTER TABLE "core_api_keys" DROP CONSTRAINT "core_api_keys_integrations_check";--> statement-breakpoint
ALTER TABLE "core_notes" DROP CONSTRAINT "core_notes_reply_to_fkey";
--> statement-breakpoint
ALTER TABLE "core_assistant_threads" DROP CONSTRAINT "core_assistant_threads_acts_as_fkey";
--> statement-breakpoint
ALTER TABLE "core_agents" DROP CONSTRAINT "core_agents_user_id_fkey";
--> statement-breakpoint
DROP INDEX "core_notes_reply_to_idx";--> statement-breakpoint
DROP INDEX "core_agents_user_id_key";--> statement-breakpoint
ALTER TABLE "core_users" DROP COLUMN "kind";--> statement-breakpoint
ALTER TABLE "core_notes" DROP COLUMN "reply_to";--> statement-breakpoint
ALTER TABLE "core_notes" DROP COLUMN "visible_with";--> statement-breakpoint
ALTER TABLE "core_notes" DROP COLUMN "denied";--> statement-breakpoint
ALTER TABLE "core_assistant_threads" DROP COLUMN "acts_as";--> statement-breakpoint
ALTER TABLE "core_agents" DROP COLUMN "user_id";--> statement-breakpoint
ALTER TABLE "core_api_keys" DROP COLUMN "integrations";