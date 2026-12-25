CREATE TABLE "core_product_label_settings" (
	"org_id" text PRIMARY KEY DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"style" text NOT NULL,
	"paper" text NOT NULL,
	"width_mm" double precision NOT NULL,
	"height_mm" double precision NOT NULL,
	"sheet_columns" integer NOT NULL,
	"sheet_rows" integer NOT NULL,
	"sheet_margin_top_mm" double precision NOT NULL,
	"sheet_margin_side_mm" double precision NOT NULL,
	"sheet_column_gap_mm" double precision NOT NULL,
	"sheet_row_gap_mm" double precision NOT NULL,
	"show_name" boolean NOT NULL,
	"show_price" boolean NOT NULL,
	"show_code" boolean NOT NULL,
	"updated_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_product_label_settings_style_check" CHECK ("core_product_label_settings"."style" IN ('barcode', 'image')),
	CONSTRAINT "core_product_label_settings_paper_check" CHECK ("core_product_label_settings"."paper" IN ('roll', 'sheet'))
);
--> statement-breakpoint
ALTER TABLE "core_product_label_settings" ADD CONSTRAINT "core_product_label_settings_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE core_product_label_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_product_label_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_product_label_settings USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
