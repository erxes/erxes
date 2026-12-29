import { AppSlug, CATALOG_MAX, type CatalogApp } from '@erxes/core-contract/mcpApps';
import { z } from 'zod';
import { config } from '~/config';
import { notFound } from '~/http/errors';
import { singleFlight } from '~/lib/singleFlight';
import { logger } from '~/logger';
import { askVault, vaultDashboard, VaultError, vaultOn } from './vaultApi';

const log = logger.child({ component: 'mcp-apps' });

const LOGOS = 'https://assets.withone.ai/connectors';

const PAGE_SIZE = 150;

const MAX_PAGES = CATALOG_MAX / PAGE_SIZE;

const CATALOG_TTL_MS = 6 * 3_600_000;

const RETRY_MS = 60_000;

/** Lists the apps for the whole server: no organisation or member is named. */
const CATALOG_READER = { identity: 'erxes-catalog', identityType: 'organization' } as const;

const logoOf = (slug: string) => `${LOGOS}/${slug}.svg`;

const popular = (slug: string, name: string, category: string, logo = slug): CatalogApp => ({
  slug,
  name,
  iconUrl: logoOf(logo),
  category,
});

const POPULAR_APPS = [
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

const Listed = z.object({
  id: z.string(),
  platform: AppSlug,
  name: z.string().nullish(),
  title: z.string().nullish(),
  image: z.string().nullish(),
  category: z.string().nullish(),
  oauth: z.boolean().nullish(),
  active: z.boolean().nullish(),
});

const Offered = z.object({ connectionDefId: z.string(), secretId: z.string().nullish() });

const Page = z.object({ rows: z.array(z.unknown()), pages: z.number().int().optional() });

type Page = Pick<z.infer<typeof Page>, 'rows' | 'pages'>;

/** Every row of a paged list; one erxes can't read is left out, not its whole page. */
const readAll = async <T>(Row: z.ZodType<T>, read: (page: number) => Promise<Page>) => {
  const first = await read(1);
  const more = Math.max(Math.min(first.pages ?? 1, MAX_PAGES) - 1, 0);
  const rest = await Promise.all(Array.from({ length: more }, (_, index) => read(index + 2)));

  return [first, ...rest].flatMap(({ rows }) =>
    rows.flatMap((row) => Row.safeParse(row).data ?? []),
  );
};

interface ConnectableApp {
  app: CatalogApp;
  definitionId: string;
  /** The OAuth app its sign-in goes through; null when it connects with keys. */
  secretId: string | null;
}

const appOf = ({ platform, name, title, image, category }: z.infer<typeof Listed>) => ({
  slug: platform,
  name: title ?? name ?? platform,
  iconUrl: image?.startsWith(`${LOGOS}/`) ? image : logoOf(platform),
  category: category ?? '',
});

const readConnectable = async () => {
  const [listed, offered] = await Promise.all([
    readAll(Listed, (page) =>
      askVault(Page, `available-connectors?page=${page}&limit=${PAGE_SIZE}`),
    ),
    readAll(Offered, (page) => vaultDashboard(CATALOG_READER, page, PAGE_SIZE)),
  ]);

  const secrets = new Map(offered.map((row) => [row.connectionDefId, row.secretId ?? null]));

  const apps = listed.flatMap((row): ConnectableApp[] => {
    const secretId = secrets.get(row.id);

    if (row.active === false || secretId === undefined || (row.oauth && !secretId)) return [];

    return [{ app: appOf(row), definitionId: row.id, secretId: row.oauth ? secretId : null }];
  });

  if (!apps.length) throw new VaultError(null);

  return [...new Map(apps.map((entry) => [entry.app.slug, entry])).values()].slice(0, CATALOG_MAX);
};

let held: { apiUrl: string; apps: ConnectableApp[]; until: number } | null = null;

const reading = singleFlight<ConnectableApp[]>();

const refresh = (apiUrl: string, before: ConnectableApp[]) =>
  reading(apiUrl, async () => {
    const { apps, ttl } = await readConnectable().then(
      (read) => ({ apps: read, ttl: CATALOG_TTL_MS }),
      (err: unknown) => {
        log.warn({ err }, 'the apps to connect could not be listed');

        return { apps: before, ttl: RETRY_MS };
      },
    );

    held = { apiUrl, apps, until: Date.now() + ttl };

    return apps;
  });

const lastRead = () => (held?.apiUrl === config.integrations.one.apiUrl ? held : null);

/** The apps erxes shows first: of the whole list once it was read, none while no app connects. */
export const popularApps = () => {
  if (!vaultOn()) return [];

  const known = new Set(lastRead()?.apps.map(({ app }) => app.slug));

  return known.size ? POPULAR_APPS.filter(({ slug }) => known.has(slug)) : POPULAR_APPS;
};

/** A list past its time is still the answer while it is read again; empty when it never was read. */
const connectableApps = async () => {
  const current = lastRead();

  if (current && current.until > Date.now()) return current.apps;

  const next = refresh(config.integrations.one.apiUrl, current?.apps ?? []);

  return current?.apps.length ? current.apps : next;
};

/** Every app a member can connect: the popular ones while the whole list can't be read. */
export const appCatalog = async () => {
  if (!vaultOn()) return [];

  const apps = await connectableApps();

  return apps.length ? apps.map(({ app }) => app) : POPULAR_APPS;
};

export const connectableApp = async (slug: string) => {
  const apps = await connectableApps();

  if (!apps.length) throw new VaultError(null);

  const found = apps.find(({ app }) => app.slug === slug);

  if (!found) throw notFound('App');

  return found;
};
