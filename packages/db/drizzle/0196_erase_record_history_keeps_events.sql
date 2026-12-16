-- core_erase_record_history kept the record's events out of core_events, which also dropped
-- webhook, automation and subscriber deliveries still due. The events now stay until retention,
-- without their timeline line, link or notification, so no timeline job brings a line back.
-- The source check compares the prefix: `_` in a plugin's name is no wildcard.
CREATE OR REPLACE FUNCTION core_erase_record_history(
  p_org_id text,
  p_source text,
  p_entity_type text,
  p_entity_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT starts_with(p_entity_type, p_source || '.') THEN
    RAISE EXCEPTION 'core_erase_record_history: the entity type must start with "%."', p_source;
  END IF;
  PERFORM core_enter_org(p_org_id, p_source);
  UPDATE core_events SET summary = NULL, link = NULL, notify = NULL
    WHERE org_id = p_org_id AND source = p_source
      AND entity_type = p_entity_type AND entity_id = p_entity_id AND summary IS NOT NULL;
  DELETE FROM core_notifications
    WHERE org_id = p_org_id AND entity_type = p_entity_type AND entity_id = p_entity_id;
  DELETE FROM core_activities
    WHERE org_id = p_org_id
      AND ((target_type = p_entity_type AND target_id = p_entity_id)
        OR (source = p_source AND entity_type = p_entity_type AND entity_id = p_entity_id));
END $$;
