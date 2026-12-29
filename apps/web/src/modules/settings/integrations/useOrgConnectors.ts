import { type CatalogApp, matchingApps } from '@erxes/core-contract/mcpApps';
import { useCan } from '~/modules/auth/session';
import { connectedSlugs } from '../assistant/connectors/AppTile';
import { appsFirst } from '../assistant/connectors/ConnectorItem';
import { useSettingsAppConnect } from '../assistant/connectors/useAppConnect';
import { useAppCatalog, useConnectors } from '../assistant/connectors/useConnectors';

/** The apps a company shares, ahead of the ones a person keeps for themselves. */
const COMPANY_APPS = ['slack', 'stripe', 'notion', 'linear', 'hubspot', 'google-drive', 'github'];

const isCompany = ({ slug }: CatalogApp) => COMPANY_APPS.includes(slug);

const companyFirst = (popular: CatalogApp[]) => [
  ...popular.filter(isCompany),
  ...popular.filter((app) => !isCompany(app)),
];

/** The popular ones, then the rest in the catalog's order. */
const popularFirst = (popular: CatalogApp[], catalog: CatalogApp[]) => {
  const slugs = new Set(popular.map(({ slug }) => slug));

  return [
    ...catalog.filter(({ slug }) => slugs.has(slug)),
    ...catalog.filter(({ slug }) => !slugs.has(slug)),
  ];
};

/** Who may share an app or a custom MCP server with the whole organisation. */
export const useManagesConnectors = () => {
  const can = useCan();

  return can('assistant.manage') && can('assistant.chat');
};

/** The organisation's connected apps and custom MCP servers, and the apps it can still connect. */
export const useOrgConnectors = (search: string) => {
  const manages = useManagesConnectors();
  const query = useConnectors(useCan()('assistant.chat'));
  const offered = manages && (query.data?.appsEnabled ?? false);
  const catalog = useAppCatalog(offered);
  const flow = useSettingsAppConnect();
  const servers = appsFirst((query.data?.data ?? []).filter(({ scope }) => scope === 'org'));
  const popular = companyFirst(query.data?.popularApps ?? []);
  const all = catalog.data && popularFirst(popular, catalog.data.data);

  return {
    query,
    servers,
    flow,
    apps: {
      offered,
      catalog,
      popular,
      all,
      /** Those a search finds; undefined until the catalog is here. */
      found: all && search ? matchingApps(all, search) : all,
      picking: {
        connected: connectedSlugs(servers),
        connecting: flow.connecting,
        onConnect: (slug: string) => flow.connect({ slug, scope: 'org' }),
      },
    },
  };
};

export type OrgApps = ReturnType<typeof useOrgConnectors>['apps'];
