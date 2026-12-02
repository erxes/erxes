CREATE TEMP TABLE publish_event_callers AS
SELECT a.grantee::regrole::text AS role
FROM pg_proc p, aclexplode(p.proacl) a
WHERE p.oid = 'core_publish_event(text, text, text, jsonb, text, text, text, text, jsonb, text, text, text, text, timestamptz)'::regprocedure
  AND a.privilege_type = 'EXECUTE' AND a.grantee <> 0 AND a.grantee <> p.proowner;
--> statement-breakpoint
DROP FUNCTION core_publish_event(text, text, text, jsonb, text, text, text, text, jsonb, text, text, text, text, timestamptz);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION core_publish_event(
  p_org_id text,
  p_source text,
  p_type text,
  p_payload jsonb DEFAULT '{}'::jsonb,
  p_subject_type text DEFAULT NULL,
  p_subject_id text DEFAULT NULL,
  p_summary text DEFAULT NULL,
  p_link text DEFAULT NULL,
  p_notify jsonb DEFAULT NULL,
  p_dedupe_key text DEFAULT NULL,
  p_actor_user_id text DEFAULT NULL,
  p_entity_type text DEFAULT NULL,
  p_entity_id text DEFAULT NULL,
  p_occurred_at timestamptz DEFAULT NULL,
  p_agent_key_id text DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_id text;
BEGIN
  IF p_type NOT LIKE p_source || '.%' THEN
    RAISE EXCEPTION 'core_publish_event: the type must start with "%."', p_source;
  END IF;
  IF p_subject_type IS NOT NULL AND p_subject_type NOT IN ('customer', 'company') THEN
    RAISE EXCEPTION 'core_publish_event: subject type must be customer or company';
  END IF;
  PERFORM core_enter_org(p_org_id, p_source);
  IF p_agent_key_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM core_api_keys WHERE id = p_agent_key_id AND org_id = p_org_id
  ) THEN
    RAISE EXCEPTION 'core_publish_event: % is not an API key of organisation %', p_agent_key_id, p_org_id;
  END IF;
  INSERT INTO core_events (
    id, org_id, source, type, payload, subject_type, subject_id, summary, link, notify, dedupe_key,
    actor_type, actor_id, agent_key_id, entity_type, entity_id, occurred_at
  ) VALUES (
    replace(gen_random_uuid()::text, '-', ''), p_org_id, p_source, p_type, coalesce(p_payload, '{}'::jsonb),
    p_subject_type, p_subject_id, p_summary, p_link, p_notify, p_dedupe_key,
    CASE WHEN p_actor_user_id IS NULL THEN 'plugin' ELSE 'user' END, coalesce(p_actor_user_id, p_source),
    p_agent_key_id, p_entity_type, p_entity_id, coalesce(p_occurred_at, now())
  )
  ON CONFLICT (org_id, source, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION core_publish_event FROM PUBLIC;
--> statement-breakpoint
DO $$
DECLARE
  r text;
BEGIN
  FOR r IN SELECT role FROM publish_event_callers LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION core_publish_event TO %s', r);
  END LOOP;
END $$;
--> statement-breakpoint
DROP TABLE publish_event_callers;
