import { type Db, portalPlugins } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { pluginProcedures } from './pluginDocument';
import { type InstalledPlugin, installedPlugins } from './plugins';

/** The installed plugins that serve the portal. */
export const portalPluginsOf = async (tx: Db, portalId: string) => {
  const attached = await tx
    .select({ plugin: portalPlugins.plugin })
    .from(portalPlugins)
    .where(eq(portalPlugins.portalId, portalId));

  return (await installedPlugins(tx)).filter(({ name }) =>
    attached.some(({ plugin }) => plugin === name),
  );
};

/**
 * What an agent can change through a portal's plugins, for its visitors and signed-in customers.
 * It may fetch their API documents, so call it outside any transaction.
 */
export const portalActions = async (plugins: InstalledPlugin[]) => {
  const titles = new Map(plugins.map(({ name, title }) => [name, title]));

  const routes = [
    ...(await pluginProcedures(plugins, 'portal')),
    ...(await pluginProcedures(plugins, 'customer')),
  ];

  return routes
    .filter((route) => route.changes && !route.denied)
    .map((route) => ({
      procedure: route.name,
      plugin: route.plugin,
      pluginTitle: titles.get(route.plugin) ?? route.plugin,
      summary: route.summary || route.name,
      description: route.description,
      hasAmount: route.amountIn !== undefined,
      signedIn: route.signedIn,
    }));
};
