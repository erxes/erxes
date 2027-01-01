ALTER TABLE "core_assistant_works" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "core_assistant_works" ADD COLUMN "snoozed_until" timestamp with time zone;--> statement-breakpoint
DO $$
DECLARE
  previous_role text := current_setting('role');
BEGIN
  IF row_security_active('core_assistant_works') AND pg_has_role(current_user, 'erxes_core_system', 'SET') THEN
    SET LOCAL ROLE erxes_core_system;
  END IF;

  IF row_security_active('core_assistant_works') THEN
    RAISE EXCEPTION 'Migration 0228 needs access to all organisations. Run as a login that can SET ROLE erxes_core_system or bypass row level security.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- The inbox starts with what still needs its member, not with all the work that ever finished.
  UPDATE "core_assistant_works" SET "reviewed_at" = "updated_at" WHERE "status" IN ('done', 'partial');

  PERFORM set_config('role', previous_role, true);
END $$;
