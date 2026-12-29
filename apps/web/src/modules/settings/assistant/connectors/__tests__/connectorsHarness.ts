import type { McpServer } from '@erxes/core-contract/mcpServers';
import { answers, callsTo } from '~/modules/loyalty/__tests__/loyaltyHarness';

const NOW = '2026-12-01T08:00:00.000Z';

export const appOf = (slug: string, name: string) => ({
  slug,
  name,
  iconUrl: `https://logos.test/${slug}.svg`,
  category: 'Communication',
});

type App = ReturnType<typeof appOf>;

export const GMAIL = appOf('gmail', 'Gmail');

export const SLACK = appOf('slack', 'Slack');

/** An app a member connected for themselves. */
export const connector = (id: string, { category: _, ...app }: App): McpServer => ({
  id,
  name: app.name,
  slug: app.slug,
  url: `https://apps.test/#${app.slug}`,
  transport: 'vault',
  auth: 'vault',
  status: 'active',
  ownerId: 'member-owner-00001',
  tools: [],
  apps: [app],
  toolsSyncedAt: NOW,
  lastError: null,
  iconUrl: app.iconUrl,
  createdAt: NOW,
  updatedAt: NOW,
  scope: 'personal',
  clientId: null,
  dynamicClient: false,
  serverApp: false,
  editable: true,
});

/** An app the organisation shares. */
export const shared = (id: string, app: App): McpServer => ({
  ...connector(id, app),
  scope: 'org',
  ownerId: null,
});

/** What core lists, with Gmail and Slack to connect. */
export const list = (data: McpServer[]) => {
  answers.set('GET /mcp-servers', () => ({
    data,
    appsEnabled: true,
    popularApps: [GMAIL, SLACK],
  }));
  answers.set('GET /mcp-apps', () => ({ data: [GMAIL, SLACK] }));
};

/** What the page sent to connect apps. */
export const starts = () => callsTo('POST', '/mcp-apps/connect').map(({ body }) => body);
