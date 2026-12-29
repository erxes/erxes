SELECT set_config('app.system', 'on', true);
--> statement-breakpoint
CREATE TEMP TABLE "_removed_personal_connection_secrets" ON COMMIT DROP AS
  SELECT "secret_id" FROM "core_integration_connections" WHERE "owner_id" IS NOT NULL
  UNION
  SELECT s."secret_id" FROM "core_integration_subscriptions" s
    JOIN "core_integration_connections" c ON c."org_id" = s."org_id" AND c."id" = s."connection_id"
    WHERE c."owner_id" IS NOT NULL;
--> statement-breakpoint
DELETE FROM "core_integration_connections" WHERE "owner_id" IS NOT NULL;
--> statement-breakpoint
DELETE FROM "core_secrets" WHERE "id" IN (SELECT "secret_id" FROM "_removed_personal_connection_secrets");
--> statement-breakpoint
SELECT set_config('app.system', '', true);
--> statement-breakpoint
ALTER TABLE "core_integration_connections" DROP CONSTRAINT "core_integration_connections_owner_id_fkey";
--> statement-breakpoint
DROP INDEX "core_integration_connections_org_key_name_key";--> statement-breakpoint
CREATE UNIQUE INDEX "core_integration_connections_org_key_name_key" ON "core_integration_connections" USING btree ("org_id","key",lower("name"));--> statement-breakpoint
ALTER TABLE "core_integration_connections" DROP COLUMN "owner_id";
