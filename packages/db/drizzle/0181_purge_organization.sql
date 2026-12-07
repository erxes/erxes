-- Deletes an organisation and everything it has: its data extension schema, its rows in every
-- plugin table, then its core_organizations row, whose cascade takes core's tables (the audit log
-- lets entries go once their organisation is gone), and its queued jobs. Plugin tables have no
-- foreign key to core_organizations, so they are found by their org_id column. A plugin table
-- whose rows another plugin table still references waits for the next pass.
--
-- It runs as its owner, the role that migrates, which owns the data schemas and core's tables and,
-- on erxes.io, is a member of every plugin role (it grants on their tables). app.org_id is set
-- for the call, so row level security still keeps every statement to this organisation. Returns
-- the number of plugin rows it deleted.
CREATE OR REPLACE FUNCTION core_purge_organization(p_org_id text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog, pg_temp AS $$
DECLARE
  v_tables text[];
  v_left text[];
  v_table text;
  v_rows integer;
  v_deleted integer := 0;
BEGIN
  IF p_org_id IS NULL OR p_org_id !~ '^[A-Za-z0-9_-]{1,40}$' THEN
    RAISE EXCEPTION 'core_purge_organization: invalid organisation id %', p_org_id;
  END IF;

  PERFORM set_config('app.org_id', p_org_id, true);

  EXECUTE format('DROP SCHEMA IF EXISTS %I CASCADE', 'data_' || p_org_id);

  SELECT coalesce(array_agg(c.relname::text ORDER BY c.relname), '{}') INTO v_tables
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'org_id' AND NOT a.attisdropped
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
    AND left(c.relname, 5) <> 'core_';

  WHILE cardinality(v_tables) > 0 LOOP
    v_left := '{}';
    FOREACH v_table IN ARRAY v_tables LOOP
      BEGIN
        EXECUTE format('DELETE FROM public.%I WHERE org_id = $1', v_table) USING p_org_id;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        v_deleted := v_deleted + v_rows;
      EXCEPTION WHEN foreign_key_violation THEN
        v_left := v_left || v_table;
      END;
    END LOOP;
    IF cardinality(v_left) = cardinality(v_tables) THEN
      RAISE EXCEPTION 'core_purge_organization: rows of % are still referenced', v_left;
    END IF;
    v_tables := v_left;
  END LOOP;

  DELETE FROM core_organizations WHERE id = p_org_id;

  IF to_regclass('core_queue.job') IS NOT NULL THEN
    DELETE FROM core_queue.job WHERE data->>'orgId' = p_org_id AND state IN ('created', 'retry');
  END IF;

  RETURN v_deleted;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION core_purge_organization(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION core_purge_organization(text) TO erxes_core_system;
