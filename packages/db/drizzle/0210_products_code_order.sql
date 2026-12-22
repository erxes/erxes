-- Fail fast rather than queue product writes behind a lock (deploy/README.md).
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "core_products_org_code_idx" ON "core_products" USING btree ("org_id",(("code" collate "C") is null),"code" collate "C","id");--> statement-breakpoint
-- The later migrations in the same transaction keep the usual wait.
SET LOCAL lock_timeout = DEFAULT;
