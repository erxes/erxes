-- Migration 0211 could see no roles under forced RLS: core_tenant_visible checks
-- app.org_id, not app.system. Restore only missing grants on the two fixed roles.
DO $$
DECLARE
  previous_role text := current_setting('role');
BEGIN
  IF row_security_active('core_roles') AND pg_has_role(current_user, 'erxes_core_system', 'SET') THEN
    SET LOCAL ROLE erxes_core_system;
  END IF;

  IF row_security_active('core_roles') THEN
    RAISE EXCEPTION 'Migration 0215 needs access to all organisations. Run as a login that can SET ROLE erxes_core_system or bypass row level security.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE core_roles
  SET grantable_permissions = ARRAY['*']
  WHERE builtin AND key IN ('owner', 'admin') AND cardinality(grantable_permissions) = 0;

  -- Other migrations share this transaction, possibly under an explicit SET ROLE.
  IF current_setting('role') <> previous_role THEN
    PERFORM set_config('role', previous_role, true);
  END IF;
END $$;
