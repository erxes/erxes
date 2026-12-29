DO $$
DECLARE
  previous_role text := current_setting('role');
BEGIN
  IF row_security_active('core_integration_connections') AND pg_has_role(current_user, 'erxes_core_system', 'SET') THEN
    SET LOCAL ROLE erxes_core_system;
  END IF;

  IF row_security_active('core_integration_connections') THEN
    RAISE EXCEPTION 'Migration 0227 needs access to all organisations. Run as a login that can SET ROLE erxes_core_system or bypass row level security.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  CREATE TEMP TABLE "_removed_personal_connection_secrets" ON COMMIT DROP AS
    SELECT "secret_id" FROM "core_integration_connections" WHERE "owner_id" IS NOT NULL
    UNION
    SELECT s."secret_id" FROM "core_integration_subscriptions" s
      JOIN "core_integration_connections" c ON c."org_id" = s."org_id" AND c."id" = s."connection_id"
      WHERE c."owner_id" IS NOT NULL;

  UPDATE "core_automations"
  SET "status" = 'paused', "updated_at" = now()
  WHERE "status" = 'active'
    AND "subscription_id" IN (
      SELECT s."id" FROM "core_integration_subscriptions" s
        JOIN "core_integration_connections" c ON c."org_id" = s."org_id" AND c."id" = s."connection_id"
        WHERE c."owner_id" IS NOT NULL
    );

  DELETE FROM "core_integration_connections" WHERE "owner_id" IS NOT NULL;
  DELETE FROM "core_secrets" WHERE "id" IN (SELECT "secret_id" FROM "_removed_personal_connection_secrets");

  IF current_setting('role') <> previous_role THEN
    PERFORM set_config('role', previous_role, true);
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE "core_integration_connections" DROP CONSTRAINT "core_integration_connections_owner_id_fkey";
--> statement-breakpoint
DROP INDEX "core_integration_connections_org_key_name_key";--> statement-breakpoint
CREATE UNIQUE INDEX "core_integration_connections_org_key_name_key" ON "core_integration_connections" USING btree ("org_id","key",lower("name"));--> statement-breakpoint
ALTER TABLE "core_integration_connections" DROP COLUMN "owner_id";
