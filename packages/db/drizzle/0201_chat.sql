CREATE TABLE "core_chat_bridge_posts" (
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"bridge_id" text NOT NULL,
	"message_id" text NOT NULL,
	"external_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_chat_bridge_posts_pkey" PRIMARY KEY("message_id","bridge_id")
);
--> statement-breakpoint
CREATE TABLE "core_chat_bridges" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"channel_id" text NOT NULL,
	"provider" text NOT NULL,
	"connection_id" text NOT NULL,
	"subscription_id" text,
	"name" text NOT NULL,
	"direction" text DEFAULT 'both' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"external_channel_id" text,
	"last_error" text,
	"last_delivered_at" timestamp with time zone,
	"last_received_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_chat_bridges_provider_check" CHECK ("core_chat_bridges"."provider" IN ('slack', 'discord', 'telegram', 'webhook')),
	CONSTRAINT "core_chat_bridges_direction_check" CHECK ("core_chat_bridges"."direction" IN ('both', 'inbound', 'outbound')),
	CONSTRAINT "core_chat_bridges_status_check" CHECK ("core_chat_bridges"."status" IN ('active', 'paused', 'failing'))
);
--> statement-breakpoint
CREATE TABLE "core_chat_channels" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"kind" text NOT NULL,
	"name" text,
	"topic" text,
	"description" text,
	"visibility" text DEFAULT 'public' NOT NULL,
	"posting" text DEFAULT 'everyone' NOT NULL,
	"allowed_roles" text[] DEFAULT '{}'::text[] NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"direct_key" text,
	"created_by" text,
	"archived_at" timestamp with time zone,
	"last_message_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_chat_channels_kind_check" CHECK ("core_chat_channels"."kind" IN ('channel', 'direct', 'group')),
	CONSTRAINT "core_chat_channels_visibility_check" CHECK ("core_chat_channels"."visibility" IN ('public', 'private')),
	CONSTRAINT "core_chat_channels_posting_check" CHECK ("core_chat_channels"."posting" IN ('everyone', 'admins')),
	CONSTRAINT "core_chat_channels_shape_check" CHECK (("core_chat_channels"."kind" = 'channel' AND "core_chat_channels"."name" IS NOT NULL AND "core_chat_channels"."direct_key" IS NULL)
        OR ("core_chat_channels"."kind" <> 'channel' AND "core_chat_channels"."direct_key" IS NOT NULL AND "core_chat_channels"."visibility" = 'private' AND NOT "core_chat_channels"."is_default"))
);
--> statement-breakpoint
CREATE TABLE "core_chat_members" (
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"channel_id" text NOT NULL,
	"user_id" text NOT NULL,
	"role" text DEFAULT 'member' NOT NULL,
	"notify" text DEFAULT 'all' NOT NULL,
	"last_read_at" timestamp with time zone,
	"starred" boolean DEFAULT false NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_chat_members_pkey" PRIMARY KEY("channel_id","user_id"),
	CONSTRAINT "core_chat_members_role_check" CHECK ("core_chat_members"."role" IN ('owner', 'admin', 'member')),
	CONSTRAINT "core_chat_members_notify_check" CHECK ("core_chat_members"."notify" IN ('all', 'mentions', 'none'))
);
--> statement-breakpoint
CREATE TABLE "core_chat_messages" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"channel_id" text NOT NULL,
	"thread_id" text,
	"user_id" text,
	"kind" text DEFAULT 'message' NOT NULL,
	"source" text DEFAULT 'erxes' NOT NULL,
	"author" jsonb,
	"bridge_id" text,
	"external_id" text,
	"body" text NOT NULL,
	"mentions" text[] DEFAULT '{}'::text[] NOT NULL,
	"file_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"reply_count" integer DEFAULT 0 NOT NULL,
	"last_reply_at" timestamp with time zone,
	"pinned_at" timestamp with time zone,
	"pinned_by" text,
	"edited_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_chat_messages_kind_check" CHECK ("core_chat_messages"."kind" IN ('message', 'system')),
	CONSTRAINT "core_chat_messages_source_check" CHECK ("core_chat_messages"."source" IN ('erxes', 'slack', 'discord', 'telegram', 'webhook'))
);
--> statement-breakpoint
CREATE TABLE "core_chat_reactions" (
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"message_id" text NOT NULL,
	"user_id" text NOT NULL,
	"emoji" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "core_chat_reactions_pkey" PRIMARY KEY("message_id","emoji","user_id")
);
--> statement-breakpoint
ALTER TABLE "core_chat_bridge_posts" ADD CONSTRAINT "core_chat_bridge_posts_bridge_id_fkey" FOREIGN KEY ("bridge_id") REFERENCES "public"."core_chat_bridges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_bridge_posts" ADD CONSTRAINT "core_chat_bridge_posts_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "public"."core_chat_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_bridge_posts" ADD CONSTRAINT "core_chat_bridge_posts_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_bridges" ADD CONSTRAINT "core_chat_bridges_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "public"."core_chat_channels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_bridges" ADD CONSTRAINT "core_chat_bridges_connection_fkey" FOREIGN KEY ("org_id","connection_id") REFERENCES "public"."core_integration_connections"("org_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_bridges" ADD CONSTRAINT "core_chat_bridges_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "public"."core_integration_subscriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_bridges" ADD CONSTRAINT "core_chat_bridges_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_channels" ADD CONSTRAINT "core_chat_channels_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_members" ADD CONSTRAINT "core_chat_members_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "public"."core_chat_channels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_members" ADD CONSTRAINT "core_chat_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_members" ADD CONSTRAINT "core_chat_members_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_messages" ADD CONSTRAINT "core_chat_messages_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "public"."core_chat_channels"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_messages" ADD CONSTRAINT "core_chat_messages_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "public"."core_chat_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_messages" ADD CONSTRAINT "core_chat_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_messages" ADD CONSTRAINT "core_chat_messages_bridge_id_fkey" FOREIGN KEY ("bridge_id") REFERENCES "public"."core_chat_bridges"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_messages" ADD CONSTRAINT "core_chat_messages_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_reactions" ADD CONSTRAINT "core_chat_reactions_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "public"."core_chat_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_reactions" ADD CONSTRAINT "core_chat_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_chat_reactions" ADD CONSTRAINT "core_chat_reactions_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "core_chat_bridge_posts_bridge_idx" ON "core_chat_bridge_posts" USING btree ("bridge_id");--> statement-breakpoint
CREATE INDEX "core_chat_bridges_channel_idx" ON "core_chat_bridges" USING btree ("org_id","channel_id");--> statement-breakpoint
CREATE INDEX "core_chat_bridges_subscription_idx" ON "core_chat_bridges" USING btree ("subscription_id") WHERE "core_chat_bridges"."subscription_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "core_chat_bridges_connection_idx" ON "core_chat_bridges" USING btree ("org_id","connection_id");--> statement-breakpoint
CREATE UNIQUE INDEX "core_chat_channels_org_name_key" ON "core_chat_channels" USING btree ("org_id",lower("name")) WHERE "core_chat_channels"."kind" = 'channel';--> statement-breakpoint
CREATE UNIQUE INDEX "core_chat_channels_org_direct_key" ON "core_chat_channels" USING btree ("org_id","direct_key") WHERE "core_chat_channels"."direct_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "core_chat_channels_org_default_key" ON "core_chat_channels" USING btree ("org_id") WHERE "core_chat_channels"."is_default";--> statement-breakpoint
CREATE INDEX "core_chat_channels_org_kind_idx" ON "core_chat_channels" USING btree ("org_id","kind","last_message_at");--> statement-breakpoint
CREATE INDEX "core_chat_members_user_idx" ON "core_chat_members" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE INDEX "core_chat_messages_channel_idx" ON "core_chat_messages" USING btree ("org_id","channel_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "core_chat_messages"."thread_id" is null;--> statement-breakpoint
CREATE INDEX "core_chat_messages_thread_idx" ON "core_chat_messages" USING btree ("org_id","thread_id","created_at","id");--> statement-breakpoint
CREATE INDEX "core_chat_messages_body_trgm_idx" ON "core_chat_messages" USING gin ("body" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "core_chat_messages_external_key" ON "core_chat_messages" USING btree ("org_id","channel_id","source","external_id") WHERE "core_chat_messages"."external_id" is not null;--> statement-breakpoint
ALTER TABLE core_chat_members ADD CONSTRAINT core_chat_members_user_org_fkey
  FOREIGN KEY (org_id, user_id) REFERENCES core_users (org_id, id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE core_chat_reactions ADD CONSTRAINT core_chat_reactions_user_org_fkey
  FOREIGN KEY (org_id, user_id) REFERENCES core_users (org_id, id) ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE core_chat_channels ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_chat_channels FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_chat_channels USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_chat_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_chat_members FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_chat_members USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_chat_messages ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_chat_messages FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_chat_messages USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_chat_reactions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_chat_reactions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_chat_reactions USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
ALTER TABLE core_chat_bridges ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_chat_bridges FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_chat_bridges USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
-- A channel changed: its page (`chat:<id>`) for whoever may read it, the sidebar (`chat`) for its members.
CREATE FUNCTION core_chat_live_send(p_org text, p_channel text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  members text[];
  is_public boolean;
BEGIN
  SELECT array_agg(user_id) INTO members FROM core_chat_members WHERE channel_id = p_channel;
  SELECT visibility = 'public' INTO is_public FROM core_chat_channels WHERE id = p_channel;
  IF coalesce(is_public, false) THEN
    PERFORM core_live_topic(p_org, 'chat:' || p_channel);
  ELSIF members IS NOT NULL THEN
    PERFORM core_live_topic(p_org, 'chat:' || p_channel, members);
  END IF;
  IF members IS NOT NULL THEN
    PERFORM core_live_topic(p_org, 'chat', members);
  END IF;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION core_chat_live_send(text, text) FROM PUBLIC;
--> statement-breakpoint
CREATE FUNCTION core_chat_rows_live() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM core_chat_live_send(s.org_id, s.channel_id) FROM (
      SELECT DISTINCT r.org_id, to_jsonb(r) ->> TG_ARGV[0] AS channel_id FROM old_rows r) s;
  ELSE
    PERFORM core_chat_live_send(s.org_id, s.channel_id) FROM (
      SELECT DISTINCT r.org_id, to_jsonb(r) ->> TG_ARGV[0] AS channel_id FROM new_rows r) s;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
-- Members who left or were removed hear it too: their sidebar drops the channel.
CREATE FUNCTION core_chat_members_gone_live() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM core_live_topic(s.org_id, 'chat', s.users)
  FROM (SELECT org_id, array_agg(DISTINCT user_id) AS users FROM old_rows GROUP BY org_id) s;
  PERFORM core_chat_live_send(s.org_id, s.channel_id)
  FROM (SELECT DISTINCT org_id, channel_id FROM old_rows) s;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE FUNCTION core_chat_reactions_live() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM core_chat_live_send(s.org_id, s.channel_id) FROM (
      SELECT DISTINCT m.org_id, m.channel_id FROM old_rows r JOIN core_chat_messages m ON m.id = r.message_id) s;
  ELSE
    PERFORM core_chat_live_send(s.org_id, s.channel_id) FROM (
      SELECT DISTINCT m.org_id, m.channel_id FROM new_rows r JOIN core_chat_messages m ON m.id = r.message_id) s;
  END IF;
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER core_chat_messages_live_insert AFTER INSERT ON core_chat_messages
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_rows_live('channel_id');
--> statement-breakpoint
CREATE TRIGGER core_chat_messages_live_update AFTER UPDATE ON core_chat_messages
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_rows_live('channel_id');
--> statement-breakpoint
CREATE TRIGGER core_chat_messages_live_delete AFTER DELETE ON core_chat_messages
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_rows_live('channel_id');
--> statement-breakpoint
CREATE TRIGGER core_chat_channels_live_update AFTER UPDATE ON core_chat_channels
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_rows_live('id');
--> statement-breakpoint
CREATE TRIGGER core_chat_members_live_insert AFTER INSERT ON core_chat_members
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_rows_live('channel_id');
--> statement-breakpoint
CREATE TRIGGER core_chat_members_live_update AFTER UPDATE ON core_chat_members
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_rows_live('channel_id');
--> statement-breakpoint
CREATE TRIGGER core_chat_members_live_delete AFTER DELETE ON core_chat_members
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_members_gone_live();
--> statement-breakpoint
CREATE TRIGGER core_chat_bridges_live_insert AFTER INSERT ON core_chat_bridges
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_rows_live('channel_id');
--> statement-breakpoint
CREATE TRIGGER core_chat_bridges_live_update AFTER UPDATE ON core_chat_bridges
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_rows_live('channel_id');
--> statement-breakpoint
CREATE TRIGGER core_chat_bridges_live_delete AFTER DELETE ON core_chat_bridges
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_rows_live('channel_id');
--> statement-breakpoint
CREATE TRIGGER core_chat_reactions_live_insert AFTER INSERT ON core_chat_reactions
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_reactions_live();
--> statement-breakpoint
CREATE TRIGGER core_chat_reactions_live_delete AFTER DELETE ON core_chat_reactions
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION core_chat_reactions_live();
--> statement-breakpoint
ALTER TABLE core_chat_bridge_posts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE core_chat_bridge_posts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY core_tenant ON core_chat_bridge_posts USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));