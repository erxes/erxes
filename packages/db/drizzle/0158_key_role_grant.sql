CREATE OR REPLACE FUNCTION core_grant_runtime(p_role text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM core_grant_data(p_role);
  PERFORM core_grant_data('erxes_core_system');
  PERFORM core_grant_data('erxes_core_keyed');
  EXECUTE format('GRANT erxes_core_system TO %I WITH INHERIT FALSE, SET TRUE', p_role);
  EXECUTE format('GRANT erxes_core_keyed TO %I WITH INHERIT FALSE, SET TRUE', p_role);
  EXECUTE format('GRANT erxes_core_reader TO %I WITH INHERIT TRUE', p_role);
  GRANT erxes_core_reader TO erxes_core_system WITH INHERIT TRUE;
  GRANT erxes_core_reader TO erxes_core_keyed WITH INHERIT TRUE;
  EXECUTE format('GRANT erxes_core_data TO %I WITH INHERIT TRUE', p_role);
  GRANT erxes_core_data TO erxes_core_system WITH INHERIT TRUE;
END $$;
--> statement-breakpoint
DO $$
DECLARE
  r text;
BEGIN
  FOR r IN
    SELECT member::regrole::text FROM pg_auth_members
    WHERE roleid = 'erxes_core_system'::regrole AND member <> current_user::regrole
  LOOP
    EXECUTE format('GRANT erxes_core_keyed TO %s WITH INHERIT FALSE, SET TRUE', r);
  END LOOP;
END $$;
