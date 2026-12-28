import type { Page } from '@playwright/test';
import { coreClient, expect, expectAccessible, test } from './fixtures';
import { signInAsNewMember } from './newMember';

const PAGE = '/settings/assistant-connectors';

/** One's connector as the member holds it: One's own sign-in can't run in a test. */
const APPS = {
  id: 'mcp-with-no-apps1',
  name: 'Apps',
  slug: 'apps',
  transport: 'streamable_http',
  auth: 'oauth',
  status: 'active',
  scope: 'personal',
  ownerId: 'owner-of-no-apps1',
  tools: [],
  apps: [],
  iconUrl: null,
  lastError: null,
  clientId: null,
  dynamicClient: true,
  serverApp: false,
  editable: true,
  toolsSyncedAt: '2026-12-28T00:00:00.000Z',
  createdAt: '2026-12-28T00:00:00.000Z',
  updatedAt: '2026-12-28T00:00:00.000Z',
};

const GMAIL = {
  slug: 'gmail',
  name: 'Gmail',
  iconUrl: 'https://assets.withone.ai/connectors/gmail.svg',
};

/** Opens the page with these connectors, and gives the member's own section. */
const openWith = async (
  page: Page,
  api: ReturnType<typeof coreClient>,
  servers: Partial<Record<keyof typeof APPS, unknown>>[],
) => {
  const listed = await api.assistant.mcpServers({});
  const data = servers.map((server) => ({ ...APPS, url: listed.appsUrl, ...server }));

  await page.route('**/core/v1/mcp-servers', (route) =>
    route.fulfill({ json: { ...listed, data } }),
  );
  await page.goto(PAGE);

  return page.getByRole('region', { name: 'Yours' });
};

test('an admin sees real apps at once and finds any other in the directory', async ({ page }) => {
  await page.goto(PAGE);

  const yours = page.getByRole('region', { name: 'Yours' });
  const shared = page.getByRole('region', { name: 'Organization' });

  await Promise.all(
    [
      'Gmail',
      'Google Calendar',
      'Slack',
      'Notion',
      'GitHub',
      'Google Drive',
      'Linear',
      'Figma',
    ].map((name) => expect(yours.getByRole('button', { name, exact: true })).toBeVisible()),
  );
  await expect(shared.getByRole('button', { name: 'Stripe' })).toBeVisible();
  await expect(shared.getByText('use a company account')).toBeVisible();
  await expect(page.getByText('One', { exact: true })).toHaveCount(0);
  await expectAccessible(page);

  await yours.getByRole('button', { name: 'Browse all apps' }).click();

  const directory = page.getByRole('dialog', { name: 'Apps' });
  const search = directory.getByRole('searchbox', { name: 'Search apps…' });

  await expect(directory.getByText('Secured by One')).toBeVisible();
  await expect(directory.getByRole('button', { name: 'Popular' })).toBeVisible();
  await expect(search).toBeFocused();
  await expectAccessible(page);

  await page.keyboard.press('ArrowDown');
  await expect(directory.getByRole('button', { name: 'Gmail', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(directory.getByRole('button', { name: 'Google Calendar' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(search).toBeFocused();

  await search.fill('slack');
  await expect(directory.getByRole('button', { name: 'Slack', exact: true })).toBeVisible();
  await expect(directory.getByRole('button', { name: 'Gmail', exact: true })).toHaveCount(0);
  await search.fill('no such app');
  await expect(directory.getByText('No app matches “no such app”')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(directory).toBeHidden();
});

test('a sign-in with no app behind it yet says where to connect one, and syncs', async ({
  page,
  api,
}) => {
  const { appsUrl } = await api.assistant.mcpServers({});

  await page.route(`**/core/v1/mcp-servers/${APPS.id}/sync`, (route) =>
    route.fulfill({ json: { ...APPS, url: appsUrl } }),
  );

  const yours = await openWith(page, api, [APPS]);

  await expect(yours.getByText('No app connected yet')).toBeVisible();
  await expect(yours.getByRole('link', { name: 'Open One' })).toHaveAttribute(
    'href',
    'https://app.withone.ai',
  );
  await expectAccessible(page);

  await yours.getByText('Sync apps', { exact: true }).click();
  await expect(page.getByText('0 apps')).toBeVisible();
});

test('a sign-in left halfway can be finished or removed', async ({ page, api }) => {
  const yours = await openWith(page, api, [{ ...APPS, status: 'needs_auth' }]);

  await expect(yours.getByText('Sign-in not finished')).toBeVisible();
  await expect(yours.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(yours.getByRole('button', { name: 'Gmail', exact: true })).toBeVisible();
  await expectAccessible(page);

  await page.route(`**/core/v1/mcp-servers/${APPS.id}`, (route) =>
    route.fulfill({ json: { ok: true } }),
  );

  const removed = page.waitForRequest(
    (request) => request.method() === 'DELETE' && request.url().endsWith(APPS.id),
  );

  const actions = yours.getByRole('button', { name: 'Actions for Apps' });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(actions).toBeInViewport({ ratio: 1 });
  await actions.click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click();
  await removed;
  await expect(page.getByText('Connector removed')).toBeVisible();
});

test('Manage signs in again to the connector it was pressed on', async ({ page, api }) => {
  const second = 'mcp-second-gmail1';

  const yours = await openWith(page, api, [
    { ...APPS, apps: [GMAIL] },
    { ...APPS, id: second, apps: [GMAIL] },
  ]);

  await page.route('**/core/v1/mcp-servers/*/authorize', (route) =>
    route.fulfill({ json: { url: `${new URL(page.url()).origin}${PAGE}` } }),
  );

  const signIn = page.waitForRequest('**/core/v1/mcp-servers/*/authorize');

  await yours.getByRole('button', { name: 'Manage Gmail' }).nth(1).click();
  expect((await signIn).url()).toContain(second);
});

test('on a phone the directory switches between its lists', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(PAGE);
  await page
    .getByRole('region', { name: 'Yours' })
    .getByRole('button', { name: 'Browse all apps' })
    .click();

  const directory = page.getByRole('dialog', { name: 'Apps' });
  const lists = directory.getByRole('combobox', { name: 'App lists' });

  await expect(lists).toHaveText('Popular');
  await expect(directory.getByRole('button', { name: 'Popular' })).toBeHidden();
  await expectAccessible(page);

  await lists.click();
  await page.getByRole('option', { name: 'All apps' }).click();
  await expect(lists).toHaveText('All apps');

  await lists.click();
  await page.getByRole('option', { name: 'Developer Tools' }).click();
  await expect(directory.getByRole('button', { name: 'GitHub', exact: true })).toBeVisible();
  await expect(directory.getByRole('button', { name: 'Gmail', exact: true })).toHaveCount(0);

  await directory.getByRole('searchbox', { name: 'Search apps…' }).fill('gmail');
  await expect(lists).toHaveText('App lists');
  await expect(directory.getByRole('button', { name: 'Gmail', exact: true })).toBeVisible();
});

test('an admin adds a custom MCP server for themselves or the organization', async ({ page }) => {
  await page.goto(PAGE);

  await page
    .getByRole('region', { name: 'Organization' })
    .getByRole('button', { name: 'Custom MCP' })
    .click();

  const sheet = page.getByRole('dialog', { name: 'Share a custom MCP' });

  await expect(sheet.getByText('use a company account')).toBeVisible();
  await expect(sheet.getByRole('textbox', { name: 'Server URL' })).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await page
    .getByRole('region', { name: 'Yours' })
    .getByRole('button', { name: 'Custom MCP' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Add a custom MCP' })).toContainText(
    'Only your assistant can use it.',
  );
});

test('a member connects apps for themselves and is refused for the organization', async ({
  browser,
  api,
  baseURL,
}) => {
  const page = await signInAsNewMember(browser, api);

  try {
    await expect(page.getByRole('heading', { name: 'Choose your language' })).toBeVisible();

    const member = coreClient(page.request, baseURL);

    await member.auth.onboarded();
    await page.goto(PAGE);
    await expect(page.getByRole('button', { name: 'Gmail', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Organization' })).toHaveCount(0);
    await expectAccessible(page);

    const { appsUrl } = await member.assistant.mcpServers({});

    await expect(
      member.assistant.addMcpServer({ url: appsUrl, scope: 'org', auth: 'oauth' }),
    ).rejects.toMatchObject({ status: 403 });
  } finally {
    await page.context().close();
  }
});
