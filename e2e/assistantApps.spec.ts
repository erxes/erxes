import type { Page } from '@playwright/test';
import { expectNoVendor, openAsNewMember, signOutApp } from './appVault';
import { ask, connectFakeModel, openAssistant } from './assistantPanel';
import { expect, expectAccessible, test } from './fixtures';

/** Does what opens an app's sign-in, answers it, and waits for its window to be gone. */
const allow = async (page: Page, app: string, opens: () => Promise<void>) => {
  const [popup] = await Promise.all([page.waitForEvent('popup'), opens()]);

  await expect(popup.getByRole('heading', { name: `Sign in to ${app}` })).toBeVisible();
  await expectNoVendor(page);
  await expectAccessible(page);

  const closed = popup.waitForEvent('close');

  await popup.getByRole('link', { name: 'Allow' }).click();
  await closed;
  await expect(page.getByRole('dialog', { name: `Connecting ${app}…` })).toHaveCount(0);
};

const signIn = async (page: Page, app: string, opens: () => Promise<void>) => {
  await allow(page, app, opens);
  await expect(page.getByText(`${app} is connected`)).toBeVisible();
};

/** Finds an app in the directory and picks it, and gives the form it asks for. */
const pick = async (page: Page, app: string) => {
  await page
    .getByRole('region', { name: 'Yours' })
    .getByRole('button', { name: 'Browse all apps' })
    .click();

  const directory = page.getByRole('dialog', { name: 'Apps' });

  await directory.getByRole('searchbox', { name: 'Search apps…' }).fill(app);
  await expect(directory.getByRole('button', { name: app, exact: true })).toBeVisible();
  await page.keyboard.press('Enter');

  return page.getByRole('dialog', { name: `Connect ${app}` });
};

test('a member signs in to an app in a popup, pauses it and disconnects it', async ({
  browser,
  api,
  baseURL,
}) => {
  const { page, yours } = await openAsNewMember(browser, api, baseURL);
  const tile = yours.getByRole('button', { name: 'Gmail', exact: true });
  const card = yours.getByRole('listitem').filter({ hasText: 'Gmail' });
  const [left] = await Promise.all([page.waitForEvent('popup'), tile.click()]);
  const closed = left.waitForEvent('close');

  await page.getByRole('button', { name: 'Cancel' }).click();
  await closed;
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await signIn(page, 'Gmail', () => tile.click());
  await expect(card.getByText('Active')).toBeVisible();
  await expect(tile).toHaveCount(0);
  await expectNoVendor(page);
  await expectAccessible(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(card.getByRole('button', { name: 'Disconnect Gmail' })).toBeInViewport({ ratio: 1 });

  await card.getByRole('switch').click();
  await expect(card.getByText('Paused: the assistant can’t use it')).toBeVisible();
  await expectAccessible(page);
  await card.getByRole('switch').click();
  await expect(card.getByText('Active')).toBeVisible();

  await card.getByRole('button', { name: 'Disconnect Gmail' }).click();

  const confirm = page.getByRole('alertdialog');

  await expect(confirm).toContainText('Disconnect Gmail? The assistant stops using it.');
  await confirm.getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.getByText('Gmail disconnected')).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(tile).toBeVisible();
});

test('a blocked popup opens from the dialog, and a refused sign-in can be tried again', async ({
  browser,
  api,
  baseURL,
}) => {
  const { page, yours } = await openAsNewMember(browser, api, baseURL);

  await page.evaluate(() => {
    const open = window.open.bind(window);

    window.open = () => {
      window.open = open;

      return null;
    };
  });
  await yours.getByRole('button', { name: 'Slack', exact: true }).click();

  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    page
      .getByRole('dialog', { name: 'Connecting Slack…' })
      .getByRole('button', { name: 'Continue to Slack' })
      .click(),
  ]);

  await popup.getByRole('link', { name: 'Deny' }).click();

  const refused = page.getByRole('dialog', { name: 'Slack is not connected' });

  await expect(refused).toContainText('Sign-in did not finish. Try again.');
  await expectNoVendor(page);
  await expectAccessible(page);
  await popup.close();

  await signIn(page, 'Slack', () => refused.getByRole('button', { name: 'Try again' }).click());
  await expect(yours.getByRole('listitem').filter({ hasText: 'Slack' })).toBeVisible();
});

test('an app that needs a key asks for it in a form', async ({ browser, api, baseURL }) => {
  const { page, yours } = await openAsNewMember(browser, api, baseURL);

  const form = await pick(page, 'Stripe');
  const key = form.getByLabel('Secret key');
  const connect = form.getByRole('button', { name: 'Connect' });

  await expect(key).toBeFocused();
  await expect(key).toHaveAttribute('type', 'password');
  await connect.click();
  await expect(form.getByText('Fill this in')).toBeVisible();
  await expectNoVendor(page);
  await expectAccessible(page);

  await key.fill('sk_wrong');
  await connect.click();
  await expect(form.getByRole('alert')).toContainText('Stripe refused to connect');
  await expect(key).toHaveValue('sk_wrong');
  await expectNoVendor(page);
  await expectAccessible(page);

  await key.fill('sk_live_1');
  await connect.click();
  await expect(page.getByText('Stripe is connected')).toBeVisible();
  await expect(form).toBeHidden();
  await expect(yours.getByRole('listitem').filter({ hasText: 'Stripe' })).toBeVisible();
});

test('an app that needs an address asks for it, then signs in', async ({
  browser,
  api,
  baseURL,
}) => {
  const { page, yours } = await openAsNewMember(browser, api, baseURL);

  const form = await pick(page, 'Jira');

  await form.getByLabel('Site address').fill('acme.atlassian.net');
  await signIn(page, 'Jira', () => form.getByRole('button', { name: 'Continue' }).click());
  await expect(yours.getByRole('listitem').filter({ hasText: 'Jira' })).toBeVisible();
});

test('every kind of question an app asks can be answered', async ({ browser, api, baseURL }) => {
  const { page } = await openAsNewMember(browser, api, baseURL);
  const form = await pick(page, '1Password');

  await form.getByLabel('Server address').fill('https://vault.example.com');
  await form.getByLabel('Access token').fill('token-1');
  await form.getByRole('combobox', { name: 'Region' }).click();
  await page.getByRole('option', { name: 'Europe (1password.eu)' }).click();
  await form.getByLabel('Vaults to read').fill('3');
  await form.getByLabel('Notes').fill('Shared with finance');
  await form.getByRole('switch', { name: 'Read only' }).click();
  await expectNoVendor(page);
  await expectAccessible(page);
  await form.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByText('1Password is connected')).toBeVisible();
});

test('the assistant connects an app from its answer', async ({ browser, api, baseURL }) => {
  await connectFakeModel({ api });

  const { page, member } = await openAsNewMember(browser, api, baseURL);
  const panel = await openAssistant(page);

  await ask(panel, 'Connect my Gmail');
  await allow(page, 'Gmail', () =>
    panel.getByRole('button', { name: 'Connect', exact: true }).click(),
  );
  await expect(panel.getByText('Connected', { exact: true })).toBeVisible();
  await expect(panel.getByText('Connected Gmail')).toBeVisible();
  await expectNoVendor(page);
  await expectAccessible(page);

  const { data } = await member.assistant.mcpServers({});

  expect(data.map(({ name, status }) => ({ name, status }))).toEqual([
    { name: 'Gmail', status: 'active' },
  ]);
});

test('an app signed out at its provider is reconnected in place', async ({
  browser,
  api,
  baseURL,
}) => {
  const { page, member, yours } = await openAsNewMember(browser, api, baseURL);

  await signIn(page, 'GitHub', () =>
    yours.getByRole('button', { name: 'GitHub', exact: true }).click(),
  );

  const { data } = await member.assistant.mcpServers({});
  const [server] = data.filter(({ transport }) => transport === 'vault');

  await signOutApp(page.request, server?.ownerId ?? '', 'github');
  await member.assistant.syncMcpServer({ id: server?.id ?? '' });
  await page.reload();

  const card = yours.getByRole('listitem').filter({ hasText: 'GitHub' });

  await expect(card.getByText('Needs sign-in')).toBeVisible();
  await expectAccessible(page);
  await signIn(page, 'GitHub', () => card.getByRole('button', { name: 'Reconnect' }).click());
  await expect(card).toHaveCount(1);
  await expect(card.getByText('Active')).toBeVisible();
});
