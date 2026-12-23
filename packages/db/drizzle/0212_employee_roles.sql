ALTER TABLE "core_agents" DROP CONSTRAINT "core_agents_key_id_fkey";
--> statement-breakpoint
ALTER TABLE "core_agents" ALTER COLUMN "key_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "core_agents" ADD CONSTRAINT "core_agents_key_id_fkey" FOREIGN KEY ("key_id") REFERENCES "public"."core_api_keys"("id") ON DELETE set null ON UPDATE no action;