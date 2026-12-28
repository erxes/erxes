import { CATALOG_MAX, type CatalogApp } from '@erxes/core-contract/mcpApps';
import type { McpApp } from '@erxes/core-db';
import { z } from 'zod';
import { config } from '~/config';
import { fetchOutbound } from '~/lib/outbound';
import { singleFlight } from '~/lib/singleFlight';
import { logger } from '~/logger';
import type { Sealed, ServerRow } from './credentials';
import { oneApiHeaders, oneMcpUrl } from './oneConnect';
import { McpAuthError, McpReachError } from './remote';

const log = logger.child({ component: 'mcp-apps' });

const LOGOS = 'https://assets.withone.ai/connectors';

const PAGE_SIZE = 150;

const CONNECTED_PAGE_SIZE = 100;

const MAX_PAGES = CATALOG_MAX / PAGE_SIZE;

const CATALOG_TTL_MS = 6 * 3_600_000;

const RETRY_MS = 60_000;

const fetchFn = fetchOutbound({ timeoutMs: 15_000, maxBytes: 2_000_000 });

const logoOf = (slug: string) => `${LOGOS}/${slug}.svg`;

const popular = (slug: string, name: string, category: string, logo = slug): CatalogApp => ({
  slug,
  name,
  iconUrl: logoOf(logo),
  category,
});

/** The apps erxes shows first, and the whole catalog while One's can't be read. */
export const POPULAR_APPS = [
  popular('gmail', 'Gmail', 'Communication'),
  popular('google-calendar', 'Google Calendar', 'Meetings & Scheduling'),
  popular('slack', 'Slack', 'Communication'),
  popular('notion', 'Notion', 'Docs & Knowledge'),
  popular('github', 'GitHub', 'Developer Tools'),
  popular('google-drive', 'Google Drive', 'Files & Storage'),
  popular('linear', 'Linear', 'Projects & Tasks'),
  popular('figma', 'Figma', 'Design & Media'),
  popular('google-docs', 'Google Docs', 'Docs & Knowledge'),
  popular('google-sheets', 'Google Sheets', 'Docs & Knowledge'),
  popular('stripe', 'Stripe', 'Finance'),
  popular('hubspot', 'HubSpot', 'Sales & CRM'),
  popular('canva', 'Canva', 'Design & Media'),
  popular('linked-in', 'LinkedIn', 'Marketing'),
  popular('x', 'X', 'Marketing'),
  popular('youtube-data', 'YouTube Data', 'Web Data & Automation', 'youtube'),
  popular('outlook-mail', 'Outlook Mail', 'Communication'),
  popular('teams', 'Teams', 'Communication'),
  popular('one-drive', 'OneDrive', 'Files & Storage'),
  popular('supabase', 'Supabase', 'Infrastructure'),
  popular('jira', 'Jira', 'Projects & Tasks'),
  popular('airtable', 'Airtable', 'Projects & Tasks'),
  popular('asana', 'Asana', 'Projects & Tasks'),
  popular('zoom', 'Zoom', 'Communication'),
];

const App = z.object({
  platform: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  name: z.string().optional(),
  title: z.string().optional(),
  image: z.string().optional(),
  category: z.string().optional(),
  active: z.boolean().optional(),
});

/** The app a row of One's lists names; a row erxes can't read is left out, not the whole page. */
const appOf = (row: unknown): CatalogApp[] => {
  const { data } = App.safeParse(row);

  if (!data || data.active === false) return [];

  const { platform, name, title, image, category = '' } = data;

  return [
    {
      slug: platform,
      name: title ?? name ?? platform,
      iconUrl: image?.startsWith(`${LOGOS}/`) ? image : logoOf(platform),
      category,
    },
  ];
};

const Page = z.object({
  rows: z.array(z.unknown()),
  pages: z.number().int().nonnegative().optional(),
});

const readPage = async (path: string, page: number, limit: number, headers = {}) => {
  const url = `${config.integrations.one.apiUrl}/v1/${path}?page=${page}&limit=${limit}`;
  const response = await fetchFn(url, { headers: { accept: 'application/json', ...headers } });

  if (response.status === 401) {
    await response.body?.cancel();

    throw new McpAuthError(null);
  }

  const { data } = Page.safeParse(await response.json().catch(() => null));

  if (!response.ok || !data) throw new McpReachError(`One refused ${path} (${response.status})`);

  return data;
};

const readAll = async (path: string, limit: number, headers?: Record<string, string>) => {
  const first = await readPage(path, 1, limit, headers);
  const more = Math.min(first.pages ?? 1, MAX_PAGES) - 1;

  const rest = await Promise.all(
    Array.from({ length: Math.max(more, 0) }, (_, index) =>
      readPage(path, index + 2, limit, headers),
    ),
  );

  const apps = [first, ...rest].flatMap(({ rows }) => rows.flatMap(appOf));

  return [...new Map(apps.map((app) => [app.slug, app])).values()].slice(0, CATALOG_MAX);
};

let held: { apiUrl: string; apps: CatalogApp[]; until: number } | null = null;

const reading = singleFlight<CatalogApp[]>();

const refreshCatalog = (apiUrl: string, before: CatalogApp[] | undefined) =>
  reading(apiUrl, async () => {
    try {
      const apps = await readAll('available-connectors', PAGE_SIZE);

      held = { apiUrl, apps, until: Date.now() + CATALOG_TTL_MS };

      return apps;
    } catch (err) {
      log.warn({ err }, 'One did not list its apps');

      const apps = before ?? POPULAR_APPS;

      held = { apiUrl, apps, until: Date.now() + RETRY_MS };

      return apps;
    }
  });

/** Every app a member can connect. A list past its time is still the answer while it is reread. */
export const appCatalog = async () => {
  const { apiUrl } = config.integrations.one;
  const current = held?.apiUrl === apiUrl ? held : null;

  if (current && current.until > Date.now()) return current.apps;

  const next = refreshCatalog(apiUrl, current?.apps);

  return current ? current.apps : next;
};

/** The apps signed in behind One, in the space these credentials act in, named as the catalog does. */
export const connectedApps = async (sealed: Sealed): Promise<McpApp[]> => {
  const [apps, catalog] = await Promise.all([
    readAll('connections/reachable', CONNECTED_PAGE_SIZE, oneApiHeaders(sealed)),
    appCatalog(),
  ]);

  const known = new Map(catalog.map((app) => [app.slug, app]));

  return apps
    .map((app) => known.get(app.slug) ?? app)
    .map(({ slug, name, iconUrl }) => ({ slug, name, iconUrl }))
    .toSorted((a, b) => a.name.localeCompare(b.name));
};

/** A server's apps to save beside its tools; nothing when it has none to list, or can't now. */
export const savedApps = async (row: ServerRow, read: () => Promise<McpApp[]>) => {
  if (row.url !== oneMcpUrl()) return {};

  try {
    return { apps: await read() };
  } catch (err) {
    log.warn({ err, mcpServerId: row.id }, 'One did not list the connected apps');

    return {};
  }
};
