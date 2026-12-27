-- A plugin's jobs are one group (pg-boss's `group_id`), so the workers limit how many of them run at
-- a time and a plugin that hangs leaves room for the others. Otherwise as in 0060_plugin_jobs.sql.
CREATE OR REPLACE FUNCTION core_plugin_job(
  p_plugin text,
  p_org_id text,
  p_name text,
  p_payload jsonb,
  p_run_at timestamptz,
  p_dedupe_key text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_job jsonb;
  v_id uuid;
BEGIN
  SELECT j INTO v_job
  FROM public.core_plugins p, jsonb_array_elements(coalesce(p.manifest->'jobs', '[]'::jsonb)) AS j
  WHERE p.name = p_plugin AND j->>'name' = p_name;
  IF v_job IS NULL THEN
    RAISE EXCEPTION 'core_enqueue_job: % declares no job "%" in its manifest', p_plugin, p_name;
  END IF;
  INSERT INTO core_queue.job (
    name, data, singleton_key, policy, start_after, keep_until, retry_limit, retry_delay,
    retry_backoff, retry_delay_max, expire_seconds, deletion_seconds, dead_letter, heartbeat_seconds,
    group_id
  )
  SELECT q.name,
    jsonb_build_object('orgId', p_org_id, 'payload', jsonb_build_object(
      'plugin', p_plugin, 'name', p_name, 'payload', coalesce(p_payload, '{}'::jsonb))),
    concat_ws(':', p_plugin, p_org_id, p_name, coalesce(p_dedupe_key, gen_random_uuid()::text)),
    q.policy, s.start_after, s.start_after + make_interval(secs => q.retention_seconds),
    coalesce((v_job->'retry'->>'attempts')::int - 1, q.retry_limit),
    coalesce((v_job->'retry'->>'delay')::int, q.retry_delay),
    q.retry_backoff,
    coalesce((v_job->'retry'->>'maxDelay')::int, q.retry_delay_max),
    q.expire_seconds, q.deletion_seconds, q.dead_letter, q.heartbeat_seconds,
    p_plugin
  FROM core_queue.queue q
  CROSS JOIN (SELECT greatest(coalesce(p_run_at, now()), now()) AS start_after) s
  WHERE q.name = 'plugin.job'
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_id;
  -- Wakes the workers, as send() does: pg-boss's channel for this schema.
  IF v_id IS NOT NULL THEN
    PERFORM pg_notify('pgboss_' || left(encode(sha224('core_queue'::bytea), 'hex'), 24), 'plugin.job');
  END IF;
  RETURN v_id;
END $$;
