import { CONNECTORS, expectNoVendor, openAsNewMember } from './appVault';
import { expect, expectAccessible, test } from './fixtures';

test('an admin sees real apps at once and finds any other in the directory', async ({ page }) => {
  await page.goto(CONNECTORS);

  const yours = page.getByRole('region', { name: 'Yours' });
  const shared = page.getByRole('region', { name: 'Organization' });

  await Promise.all(
    ['Gmail', 'Google Calendar', 'Slack', 'GitHub'].map((name) =>
      expect(yours.getByRole('button', { name, exact: true })).toBeVisible(),
    ),
  );
  await expect(shared.getByRole('button', { name: 'Stripe' })).toBeVisible();
  await expect(shared.getByText('use a company account')).toBeVisible();
  await expectNoVendor(page);
  await expectAccessible(page);

  await yours.getByRole('button', { name: 'Browse all apps' }).click();

  const directory = page.getByRole('dialog', { name: 'Apps' });
  const search = directory.getByRole('searchbox', { name: 'Search apps…' });

  await expect(directory.getByRole('button', { name: 'Popular' })).toBeVisible();
  await expect(search).toBeFocused();
  await expectNoVendor(page);
  await expectAccessible(page);

  await page.keyboard.press('ArrowDown');
  await expect(directory.getByRole('button', { name: 'Gmail', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(directory.getByRole('button', { name: 'Google Calendar' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(search).toBeFocused();

  await search.fill('trello');
  await expect(directory.getByRole('button', { name: 'Trello', exact: true })).toBeVisible();
  await expect(directory.getByRole('button', { name: 'Gmail', exact: true })).toHaveCount(0);
  await search.fill('no such app');
  await expect(directory.getByText('No app matches “no such app”')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(directory).toBeHidden();
});

test('a server that connects no apps offers only custom MCP servers', async ({ page, api }) => {
  const listed = await api.assistant.mcpServers({});

  await page.route('**/core/v1/mcp-servers', (route) =>
    route.fulfill({ json: { ...listed, data: [], appsEnabled: false, popularApps: [] } }),
  );
  await page.goto(CONNECTORS);

  await expect(page.getByRole('button', { name: 'Custom MCP' })).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Browse all apps' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Gmail', exact: true })).toHaveCount(0);
});

test('on a phone the directory switches between its lists', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(CONNECTORS);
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
  await page.goto(CONNECTORS);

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
  const { page, member, yours } = await openAsNewMember(browser, api, baseURL);

  await expect(yours.getByRole('button', { name: 'Gmail', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Organization' })).toHaveCount(0);
  await expectAccessible(page);

  await expect(
    member.assistant.startAppConnect({ slug: 'gmail', scope: 'org' }),
  ).rejects.toMatchObject({ status: 403 });
});
