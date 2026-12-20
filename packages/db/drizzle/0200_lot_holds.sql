ALTER TABLE "core_stock_lots" ADD COLUMN "held_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "core_stock_lots" ADD COLUMN "hold_reason" text;--> statement-breakpoint
CREATE INDEX "core_stock_moves_org_lot_idx" ON "core_stock_moves" USING btree ("org_id","lot_id","date");