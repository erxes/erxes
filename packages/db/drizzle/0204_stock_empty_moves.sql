-- 0203 dropped cost, so a move that changed only the cost is left with no amount and says
-- nothing. Core writes no such move. The migration owner is bound by forced RLS, so the table
-- stops forcing it until they are gone.
ALTER TABLE core_stock_moves NO FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DELETE FROM core_stock_moves WHERE count = 0 AND soon_in = 0 AND soon_out = 0;
--> statement-breakpoint
ALTER TABLE core_stock_moves FORCE ROW LEVEL SECURITY;
