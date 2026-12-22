CREATE TABLE "core_assistant_devices" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text DEFAULT nullif(current_setting('app.org_id', true), '') NOT NULL,
	"user_id" text NOT NULL,
	"session_version" integer NOT NULL,
	"session_id" text NOT NULL,
	"token_digest" text NOT NULL,
	"token_secret_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "core_assistant_threads" ADD COLUMN "seen_reply" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "core_agent_submissions" ADD COLUMN "reply_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "core_assistant_devices" ADD CONSTRAINT "core_assistant_devices_token_secret_id_fkey" FOREIGN KEY ("token_secret_id") REFERENCES "public"."core_secrets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_devices" ADD CONSTRAINT "core_assistant_devices_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."core_organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core_assistant_devices" ADD CONSTRAINT "core_assistant_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."core_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "core_assistant_devices_token_key" ON "core_assistant_devices" USING btree ("org_id","token_digest");--> statement-breakpoint
CREATE INDEX "core_assistant_devices_user_idx" ON "core_assistant_devices" USING btree ("org_id","user_id");--> statement-breakpoint
CREATE INDEX "core_agent_submissions_reply_due_idx" ON "core_agent_submissions" USING btree ("org_id","storage_key","reply_due_at") WHERE "core_agent_submissions"."reply_due_at" is not null;
--> statement-breakpoint
ALTER TABLE core_assistant_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE core_assistant_devices FORCE ROW LEVEL SECURITY;
CREATE POLICY core_tenant ON core_assistant_devices
  USING (core_tenant_visible(org_id)) WITH CHECK (core_tenant_visible(org_id));
--> statement-breakpoint
CREATE TRIGGER core_assistant_devices_drop_secrets AFTER DELETE OR UPDATE OF token_secret_id ON core_assistant_devices
  FOR EACH ROW EXECUTE FUNCTION core_drop_secrets('token_secret_id');
