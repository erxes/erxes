import { coreClient, expect, expectAccessible, test } from './fixtures';
import { signInAsNewMember } from './newMember';

const PAGE = '/settings/assistant-connectors';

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
  const listed = await api.assistant.mcpServers({});

  const server = {
    id: 'mcp-with-no-apps1',
    name: 'Apps',
    slug: 'apps',
    url: listed.appsUrl,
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

  await page.route('**/core/v1/mcp-servers', (route) =>
    route.fulfill({ json: { ...listed, data: [server] } }),
  );
  await page.route(`**/core/v1/mcp-servers/${server.id}/sync`, (route) =>
    route.fulfill({ json: server }),
  );
  await page.goto(PAGE);

  const yours = page.getByRole('region', { name: 'Yours' });

  await expect(yours.getByText('No app connected yet')).toBeVisible();
  await expect(yours.getByRole('link', { name: 'Open One' })).toHaveAttribute(
    'href',
    'https://app.withone.ai',
  );
  await expectAccessible(page);

  await yours.getByText('Sync apps', { exact: true }).click();
  await expect(page.getByText('0 apps')).toBeVisible();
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
