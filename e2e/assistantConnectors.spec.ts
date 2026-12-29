import { CONNECTORS, expectNoVendor, INTEGRATIONS, openAsNewMember } from './appVault';
import { expect, expectAccessible, test } from './fixtures';

test('an admin sees real apps at once and finds any other in the directory', async ({ page }) => {
  await page.goto(CONNECTORS);

  const yours = page.getByRole('region', { name: 'Yours' });

  await Promise.all(
    ['Gmail', 'Google Calendar', 'Slack', 'GitHub'].map((name) =>
      expect(yours.getByRole('button', { name, exact: true })).toBeVisible(),
    ),
  );
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Yours']);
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

  // What the organization shares is among its integrations.
  await page.getByRole('link', { name: 'Organization integrations' }).click();
  await expect(page).toHaveURL(new RegExp(`${INTEGRATIONS}$`));
  await expect(page.getByRole('region', { name: 'Apps', exact: true })).toBeVisible();
});

test('an admin finds services and apps at once, and browses every app in place', async ({
  page,
}) => {
  await page.goto(INTEGRATIONS);

  const views = page.getByRole('navigation', { name: 'Integration lists' });
  const search = page.getByRole('searchbox', { name: 'Search integrations…' });
  const apps = page.getByRole('region', { name: 'Apps', exact: true });
  const gateways = page.getByRole('region', { name: 'Payment gateways' });

  await expect(apps.getByRole('button', { name: 'Slack', exact: true })).toBeVisible();
  await expect(apps.getByText('Use a company account.')).toBeVisible();
  await expect(gateways).toBeVisible();
  await expectAccessible(page);

  await search.fill('stripe');
  await expect(apps.getByRole('button', { name: /^Stripe/ })).toBeVisible();
  await expect(gateways.getByRole('link', { name: /Stripe/ })).toBeVisible();
  await expect(apps.getByRole('button', { name: 'Slack', exact: true })).toHaveCount(0);
  await search.fill('no such app');
  await expect(page.getByText('No integrations match')).toBeVisible();
  await expectAccessible(page);
  await search.fill('');

  await apps.getByRole('button', { name: 'Browse all apps' }).click();
  await expect(page).toHaveURL(/\?view=apps$/);
  await expect(views.getByRole('button', { name: /^Apps/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(gateways).toHaveCount(0);
  await expect(apps.getByRole('button', { name: 'Gmail', exact: true })).toBeVisible();
  await expectNoVendor(page);
  await expectAccessible(page);

  await apps.getByRole('combobox', { name: 'Categories' }).click();
  await page.getByRole('option', { name: 'Developer Tools' }).click();
  await expect(apps.getByRole('button', { name: 'GitHub', exact: true })).toBeVisible();
  await expect(apps.getByRole('button', { name: 'Gmail', exact: true })).toHaveCount(0);

  // On a phone the views are one list.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(views).toBeHidden();
  await expectAccessible(page);
  await page.getByRole('combobox', { name: 'Integration lists' }).click();
  await page.getByRole('option', { name: /^Banks/ }).click();
  await expect(page.getByRole('region', { name: 'Banks' })).toBeVisible();
  await expect(apps).toHaveCount(0);
  await page.goBack();
  await expect(apps).toBeVisible();
});

test('a server that connects no apps offers only custom MCP servers', async ({ page, api }) => {
  const listed = await api.assistant.mcpServers({});

  await page.route('**/core/v1/mcp-servers', (route) =>
    route.fulfill({ json: { ...listed, data: [], appsEnabled: false, popularApps: [] } }),
  );

  const browse = page.getByRole('button', { name: 'Browse all apps' });

  await page.goto(CONNECTORS);
  await expect(page.getByRole('button', { name: 'Custom MCP' })).toBeVisible();
  await expect(browse).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Gmail', exact: true })).toHaveCount(0);

  // No apps to view, so an old link to them opens everything.
  await page.goto(`${INTEGRATIONS}?view=apps`);
  await expect(page.getByRole('button', { name: 'Custom MCP' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Payment gateways' })).toBeVisible();
  await expect(browse).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Apps', exact: true })).toHaveCount(0);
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
  await page.goto(INTEGRATIONS);
  await page.getByRole('button', { name: 'Custom MCP' }).click();

  const sheet = page.getByRole('dialog', { name: 'Share a custom MCP' });

  await expect(sheet.getByText('use a company account')).toBeVisible();
  await expect(sheet.getByRole('textbox', { name: 'Server URL' })).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await page.goto(CONNECTORS);
  await page.getByRole('button', { name: 'Custom MCP' }).click();
  await expect(page.getByRole('dialog', { name: 'Add a custom MCP' })).toContainText(
    'Only your assistant can use it.',
  );
});

test('a sign-in that did not finish says so on Integrations until it is dismissed', async ({
  page,
}) => {
  await page.goto(`${INTEGRATIONS}?error=access_denied`);

  const failed = page.getByText('Sign-in did not finish. Try again.');

  await expect(failed).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(failed).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${INTEGRATIONS}$`));
});

test('a member connects apps for themselves and is refused for the organization', async ({
  browser,
  api,
  baseURL,
}) => {
  const { page, member, yours } = await openAsNewMember(browser, api, baseURL);

  await expect(yours.getByRole('button', { name: 'Gmail', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Organization integrations' })).toHaveCount(0);
  await expectAccessible(page);

  await expect(
    member.assistant.startAppConnect({ slug: 'gmail', scope: 'org' }),
  ).rejects.toMatchObject({ status: 403 });

  await page.goto(INTEGRATIONS);
  await expect(page).not.toHaveURL(new RegExp(INTEGRATIONS));
  await expect(page.getByRole('link', { name: 'Integrations' })).toHaveCount(0);
});
