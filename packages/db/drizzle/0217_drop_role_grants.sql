-- The previous API still reads "grantable_permissions" while this deploys, so the column stays.
-- Drop it in a later release, once no running API reads it.
ALTER TABLE "core_roles" DROP CONSTRAINT "core_roles_grantable_subset";
