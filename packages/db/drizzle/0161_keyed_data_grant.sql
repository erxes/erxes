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
  GRANT erxes_core_data TO erxes_core_keyed WITH INHERIT TRUE;
END $$;
--> statement-breakpoint
GRANT erxes_core_data TO erxes_core_keyed WITH INHERIT TRUE;
