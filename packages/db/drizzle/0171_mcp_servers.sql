CREATE TABLE "core_mcp_servers" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"url" text NOT NULL,
	"transport" text NOT NULL,
	"auth" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"owner_id" text,
	"secret_id" text,
	"oauth_meta" jsonb,
	"tools" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"tools_synced_at" timestamp with time zone,
	"last_error" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_mcp_servers_transport_check" CHECK ("core_mcp_servers"."transport" IN ('streamable_http', 'sse')),
	CONSTRAINT "core_mcp_servers_auth_check" CHECK ("core_mcp_servers"."auth" IN ('none', 'bearer', 'headers', 'oauth')),
	CONSTRAINT "core_mcp_servers_status_check" CHECK ("core_mcp_servers"."status" IN ('active', 'needs_auth', 'disabled')),
	CONSTRAINT "core_mcp_servers_slug_check" CHECK ("core_mcp_servers"."slug" ~ '^[a-z0-9][a-z0-9_]{0,31}$')
);
--> statement-breakpoint
ALTER TABLE "core_api_keys" ADD COLUMN "mcp_servers" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "core_mcp_servers" ADD CONSTRAINT "core_mcp_servers_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_mcp_servers" ADD CONSTRAINT "core_mcp_servers_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_mcp_servers" ADD CONSTRAINT "core_mcp_servers_secret_id_fkey" FOREIGN KEY ("secret_id") REFERENCES "public"."core_secrets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_mcp_servers_org_owner_slug_key" ON "core_mcp_servers" USING btree ("org_id",coalesce("owner_id", ''),"slug");--> statement-breakpoint
CREATE INDEX "core_mcp_servers_org_owner_idx" ON "core_mcp_servers" USING btree ("org_id","owner_id");--> statement-breakpoint
ALTER TABLE "core_api_keys" ADD CONSTRAINT "core_api_keys_mcp_servers_check" CHECK ("core_api_keys"."kind" = 'regular' OR "core_api_keys"."mcp_servers" = '{}'::text[]);--> statement-breakpoint
CREATE TRIGGER core_mcp_servers_drop_secrets AFTER DELETE OR UPDATE OF secret_id ON core_mcp_servers
  FOR EACH ROW EXECUTE FUNCTION core_drop_secrets('secret_id');
--> statement-breakpoint
ALTER TABLE core_mcp_servers ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_mcp_servers FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_mcp_servers USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
