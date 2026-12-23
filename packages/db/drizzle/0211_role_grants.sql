ALTER TABLE "core_roles" ADD COLUMN "grantable_permissions" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "core_roles" ADD CONSTRAINT "core_roles_grantable_subset" CHECK ('*' = ANY("core_roles"."permissions") OR "core_roles"."permissions" @> "core_roles"."grantable_permissions");
--> statement-breakpoint
-- Fixed roles keep their authority. Editable roles need explicit grants.
SELECT set_config('app.system', 'on', true);
--> statement-breakpoint
UPDATE core_roles SET grantable_permissions = ARRAY['*'] WHERE key IN ('owner', 'admin');
--> statement-breakpoint
SELECT set_config('app.system', '', true);
