import { type CatalogApp, matchingApps } from '@erxes/core-contract/mcpApps';
import { type Caller, enterScope, withOrg } from '@erxes/core-db';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { agentTool } from '~/modules/agents/tool';
import { listIntegrations } from '~/modules/integrations/integrationList';
import { listed } from '~/modules/mcpClient/queries';
import { appCatalog, popularApps } from '~/modules/mcpClient/vaultCatalog';
import { isModelSelectionLocked } from '~/modules/assistant/locked';

type Member = Extract<Caller, { type: 'user' }>;

type Integration = Awaited<ReturnType<typeof listIntegrations>>['data'][number];

const integrationOf = (integration: Integration) => ({
  key: integration.key,
  name: integration.name,
  summary: integration.summary,
  category: integration.category,
  scopes: integration.scopes,
  auth: integration.oauth ? ('oauth' as const) : ('keys' as const),
  connectable:
    integration.keyed &&
    integration.connection === null &&
    (integration.oauth === null || integration.oauth.client !== null),
  connected: integration.status.state === 'connected',
});

const MAX_SERVERS = 50;

const MAX_MATCHES = 20;

const shownUrl = (raw: string) => {
  const url = URL.parse(raw);

  return url ? `${url.origin}${url.pathname}` : '';
};

const connectableOf = (member: Member, orgId: string, apps: CatalogApp[]) =>
  enterScope(member, orgId, () =>
    withOrg(orgId, async (tx) => {
      const servers = await listed(tx);
      const isApp = ({ transport }: (typeof servers)[number]) => transport === 'vault';

      return {
        integrations: (await listIntegrations(tx)).data
          .filter((integration) => !isModelSelectionLocked() || integration.category !== 'ai')
          .map(integrationOf),
        apps: apps.map(({ slug, name }) => ({
          key: slug,
          name,
          connected: servers
            .filter(
              (server) =>
                isApp(server) &&
                server.status === 'active' &&
                server.apps.some((app) => app.slug === slug),
            )
            .map(({ scope }) => scope),
        })),
        mcpServers: servers
          .filter((server) => !isApp(server))
          .slice(0, MAX_SERVERS)
          .map((server) => ({
            id: server.id,
            name: server.name,
            url: shownUrl(server.url),
            scope: server.scope,
            auth: server.auth,
            status: server.status,
            toolsCount: server.tools.length,
          })),
      };
    }),
  );

export const listConnectable = (orgId: string, caller: () => Promise<Member | null>) =>
  agentTool({
    name: 'listConnectable',
    description:
      'The apps, AI providers and outside MCP servers the member can connect, and which are connected already. Call it before you show a Connect card. It reads no keys or tokens.',
    input: z.object({
      app: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .optional()
        .describe('An app to look up by name, such as "Trello"; without it, the popular apps.'),
    }),
    execute: async ({ app }) => {
      const member = await caller();

      if (!member)
        throw fail('UNAUTHORIZED', 'The member who started this chat is no longer active');

      const apps = app
        ? matchingApps(await appCatalog(), app).slice(0, MAX_MATCHES)
        : popularApps();

      return connectableOf(member, orgId, apps);
    },
  });
