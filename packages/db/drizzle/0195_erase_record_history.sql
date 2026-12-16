-- A plugin deleting one of its records for good erases what core keeps of it: the record's
-- events, its timeline and its lines on customers' timelines (notes and reactions go with
-- their entries), and members' notifications about it. Only the plugin's own record types.
--   SELECT core_erase_record_history('<org id>', 'ecommerce', 'ecommerce.order', '<order id>');
CREATE OR REPLACE FUNCTION core_erase_record_history(
  p_org_id text,
  p_source text,
  p_entity_type text,
  p_entity_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF p_entity_type NOT LIKE p_source || '.%' THEN
    RAISE EXCEPTION 'core_erase_record_history: the entity type must start with "%."', p_source;
  END IF;
  PERFORM core_enter_org(p_org_id, p_source);
  DELETE FROM core_notifications
    WHERE org_id = p_org_id AND entity_type = p_entity_type AND entity_id = p_entity_id;
  DELETE FROM core_activities
    WHERE org_id = p_org_id
      AND ((target_type = p_entity_type AND target_id = p_entity_id)
        OR (source = p_source AND entity_type = p_entity_type AND entity_id = p_entity_id));
  DELETE FROM core_events
    WHERE org_id = p_org_id AND source = p_source
      AND entity_type = p_entity_type AND entity_id = p_entity_id;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION core_erase_record_history FROM PUBLIC;
--> statement-breakpoint
-- Every plugin role may call it, as it may write audit entries.
DO $$
DECLARE
  r text;
BEGIN
  FOR r IN
    SELECT a.grantee::regrole::text
    FROM pg_proc p, aclexplode(p.proacl) a
    WHERE p.proname = 'core_record_audit' AND a.privilege_type = 'EXECUTE'
      AND a.grantee <> 0 AND a.grantee <> p.proowner
  LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION core_erase_record_history TO %s', r);
  END LOOP;
END $$;
