-- Workspaces erxes.io deleted that core has not finished deleting (or whose deletion failed) give
-- up their address, as a deletion now does at once, so erxes.io can make a new workspace there.
SELECT set_config('app.system', 'on', true);--> statement-breakpoint
UPDATE "core_organizations" SET "subdomain" = "id" || '.deleted', "updated_at" = now()
WHERE "id" IN (SELECT "data"->>'orgId' FROM core_queue.job WHERE "name" = 'saas.workspace.delete')
  AND "subdomain" NOT LIKE '%.deleted';--> statement-breakpoint
SELECT set_config('app.system', '', true);
