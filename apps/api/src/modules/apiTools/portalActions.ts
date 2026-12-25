import { type Db, portalPlugins } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { pluginProcedures } from './pluginDocument';
import { installedPlugins } from './plugins';

/** What an agent on the portal can change, for its visitors and signed-in customers, by plugin. */
export const portalActions = async (tx: Db, portalId: string) => {
  const attached = await tx
    .select({ plugin: portalPlugins.plugin })
    .from(portalPlugins)
    .where(eq(portalPlugins.portalId, portalId));

  const plugins = (await installedPlugins(tx)).filter(({ name }) =>
    attached.some(({ plugin }) => plugin === name),
  );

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
