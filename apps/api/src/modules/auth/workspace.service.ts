import { organizations, pluginInstallations, plugins, withOrg, withSystem } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { licenseAccess, stricter } from '~/modules/license/license';
import { installedWhere } from '~/modules/plugins/pluginDelivery';
import { accessOf } from '~/modules/saas/access';
import { entitlementsOf } from '~/modules/saas/entitlements';
import { organizationOf } from './providerSignIn.service';

/**
 * The organisation's running plugins with an employee API (`api.docs` for `employee`), unless the
 * plan or the erxes license has turned them off: each with its document's address.
 */
const employeeApisOf = async (orgId: string) => {
  const rows = await withOrg(orgId, (tx) =>
    tx
      .select({ plugin: plugins.name, manifest: plugins.manifest })
      .from(pluginInstallations)
      .innerJoin(plugins, eq(plugins.name, pluginInstallations.plugin))
      .where(installedWhere()),
  );

  const plan = await entitlementsOf(orgId);

  const apis = await Promise.all(
    rows.map(async ({ plugin, manifest }) => {
      const doc = manifest?.api?.docs?.find((entry) => entry.audience === 'employee');

      if (!manifest?.api || !doc) return [];

      const access = stricter(accessOf(plan, plugin), await licenseAccess(plugin, manifest));

      return access === 'off' ? [] : [{ plugin, docs: `${manifest.api.url}${doc.path}` }];
    }),
  );

  return apis.flat().toSorted((a, b) => a.plugin.localeCompare(b.plugin));
};

/**
 * The workspace an employee app signs in to: the organisation the request names (as sign-in
 * finds it) and its employee APIs; 404 when it names none.
 */
export const findWorkspace = async (subdomain: string | undefined, host: string | undefined) => {
  const orgId = await organizationOf(subdomain, host);

  if (!orgId) throw fail('NOT_FOUND', 'No workspace at this address');

  const [organization] = await withSystem('workspace discovery', (tx) =>
    tx
      .select({ id: organizations.id, name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, orgId)),
  );

  if (!organization) throw fail('NOT_FOUND', 'No workspace at this address');

  return { organization, employeeApis: await employeeApisOf(orgId) };
};
