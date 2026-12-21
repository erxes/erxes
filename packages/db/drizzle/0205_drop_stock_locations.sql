-- Shelves go: no app put stock on one. The migration stops if a move or a balance does name one,
-- so no organisation's record of where its goods are is lost. The migration owner is bound by
-- forced RLS, so both tables stop forcing it while they are read.
ALTER TABLE "core_stock_moves" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_stock_balances" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM core_stock_moves WHERE location_id IS NOT NULL)
    OR EXISTS (SELECT 1 FROM core_stock_balances WHERE location_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Stock is kept on stock locations: move it off them before this migration';
  END IF;
END
$$;--> statement-breakpoint
ALTER TABLE "core_stock_moves" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_stock_balances" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "core_stock_balances" DROP CONSTRAINT "core_stock_balances_org_spot_key";--> statement-breakpoint
ALTER TABLE "core_stock_balances" DROP CONSTRAINT "core_stock_balances_location_fkey";--> statement-breakpoint
ALTER TABLE "core_stock_moves" DROP CONSTRAINT "core_stock_moves_location_fkey";--> statement-breakpoint
DROP INDEX "core_stock_balances_org_location_idx";--> statement-breakpoint
ALTER TABLE "core_stock_balances" DROP COLUMN "location_id";--> statement-breakpoint
ALTER TABLE "core_stock_moves" DROP COLUMN "location_id";--> statement-breakpoint
ALTER TABLE "core_stock_balances" ADD CONSTRAINT "core_stock_balances_org_spot_key" UNIQUE NULLS NOT DISTINCT("org_id","product_id","branch_id","department_id","lot_id");--> statement-breakpoint
DROP TABLE "core_stock_locations";
