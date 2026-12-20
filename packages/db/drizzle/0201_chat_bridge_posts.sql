CREATE TABLE "core_chat_bridge_posts" (
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"bridge_id" text NOT NULL,
	"message_id" text NOT NULL,
	"external_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_chat_bridge_posts_pkey" PRIMARY KEY("message_id","bridge_id")
);
--> statement-breakpoint
ALTER TABLE "core_chat_bridge_posts" ADD CONSTRAINT "core_chat_bridge_posts_bridge_id_fkey" FOREIGN KEY ("bridge_id") REFERENCES "public"."core_chat_bridges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_bridge_posts" ADD CONSTRAINT "core_chat_bridge_posts_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "public"."core_chat_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_bridge_posts" ADD CONSTRAINT "core_chat_bridge_posts_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_chat_bridge_posts_bridge_idx" ON "core_chat_bridge_posts" USING btree ("bridge_id");--> statement-breakpoint
ALTER TABLE core_chat_bridge_posts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_chat_bridge_posts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_chat_bridge_posts USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));