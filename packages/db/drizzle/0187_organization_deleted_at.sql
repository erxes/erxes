DROP INDEX "core_organizations_subdomain_key";--> statement-breakpoint
ALTER TABLE "core_organizations" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
-- Workspaces erxes.io deleted that are not gone yet: still queued, failed, or renamed by 0186.
SELECT set_config('app.system', 'on', true);--> statement-breakpoint
UPDATE "core_organizations" SET "deleted_at" = now()
WHERE "id" IN (SELECT "data"->>'orgId' FROM core_queue.job WHERE "name" = 'saas.workspace.delete')
  OR "subdomain" LIKE '%.deleted';--> statement-breakpoint
SELECT set_config('app.system', '', true);--> statement-breakpoint
CREATE UNIQUE INDEX "core_organizations_subdomain_key" ON "core_organizations" USING btree (lower("subdomain")) WHERE "core_organizations"."deleted_at" is null;