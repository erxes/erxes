-- Deletes an organisation and everything it has: its data extension schema, its rows in every
-- table with org_id (core's and plugins'), then its core_organizations row and its queued jobs.
-- Not every table reaches the organisation by a cascading foreign key (plugin tables have none,
-- and some core tables hang off another table with NO ACTION), so each table is emptied of the
-- organisation's rows directly. A table whose rows another table still references waits for the
-- next pass. core.audit_prune lets the append-only audit log give up the organisation's entries.
--
-- It runs as its owner, the role that migrates, which owns the data schemas and core's tables and,
-- on erxes.io, is a member of every plugin role (it grants on their tables). app.org_id is set
-- for the call, so row level security still keeps every statement to this organisation. The
-- search path puts pg_catalog first: plugin roles may create objects in public, and none of them
-- may stand in for a built-in this function calls (core's triggers still find their functions in
-- public). Returns the number of rows it deleted directly.
CREATE OR REPLACE FUNCTION core_purge_organization(p_org_id text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp AS $$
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
  PERFORM set_config('core.audit_prune', 'on', true);

  EXECUTE format('DROP SCHEMA IF EXISTS %I CASCADE', 'data_' || p_org_id);

  SELECT coalesce(array_agg(c.relname::text ORDER BY c.relname), '{}') INTO v_tables
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'org_id' AND NOT a.attisdropped
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
    AND c.relname <> 'core_organizations';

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

  DELETE FROM public.core_organizations WHERE id = p_org_id;

  IF to_regclass('core_queue.job') IS NOT NULL THEN
    DELETE FROM core_queue.job WHERE data->>'orgId' = p_org_id AND state IN ('created', 'retry');
  END IF;

  PERFORM set_config('core.audit_prune', '', true);

  RETURN v_deleted;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION core_purge_organization(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION core_purge_organization(text) TO erxes_core_system;
