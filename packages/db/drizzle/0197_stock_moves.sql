CREATE TABLE "core_stock_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"source" text NOT NULL,
	"doc_type" text NOT NULL,
	"doc_id" text NOT NULL,
	"version" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_stock_documents_org_doc_key" UNIQUE("org_id","source","doc_type","doc_id")
);
--> statement-breakpoint
CREATE TABLE "core_stock_moves" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"document_id" text NOT NULL,
	"product_id" text NOT NULL,
	"branch_id" text,
	"department_id" text,
	"count" double precision DEFAULT 0 NOT NULL,
	"cost" double precision DEFAULT 0 NOT NULL,
	"soon_in" double precision DEFAULT 0 NOT NULL,
	"soon_out" double precision DEFAULT 0 NOT NULL,
	"date" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_stock_documents" ADD CONSTRAINT "core_stock_documents_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_stock_moves" ADD CONSTRAINT "core_stock_moves_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_stock_moves" ADD CONSTRAINT "core_stock_moves_document_fkey" FOREIGN KEY ("document_id") REFERENCES "public"."core_stock_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_stock_moves" ADD CONSTRAINT "core_stock_moves_product_fkey" FOREIGN KEY ("org_id","product_id") REFERENCES "public"."core_products"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_stock_moves_org_document_idx" ON "core_stock_moves" USING btree ("org_id","document_id");--> statement-breakpoint
CREATE INDEX "core_stock_moves_org_product_place_idx" ON "core_stock_moves" USING btree ("org_id","product_id","branch_id","department_id","date");--> statement-breakpoint
ALTER TABLE core_stock_documents ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_stock_documents FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_stock_documents USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_stock_moves ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_stock_moves FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_stock_moves USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
