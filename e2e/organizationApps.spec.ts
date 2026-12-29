import { CONNECTORS, INTEGRATIONS, signIn, signOutApp } from './appVault';
import { expect, expectAccessibleInBothThemes, test } from './fixtures';

test('an admin shares an app on Integrations, reconnects it and disconnects it', async ({
  page,
  api,
}) => {
  const shared = async () =>
    (await api.assistant.mcpServers({})).data.filter(
      ({ name, scope }) => name === 'Trello' && scope === 'org',
    );

  // A run that stopped halfway leaves its app behind.
  await Promise.all((await shared()).map(({ id }) => api.assistant.removeMcpServer({ id })));
  await page.goto(`${INTEGRATIONS}?view=apps`);

  const tile = page
    .getByRole('region', { name: 'Apps', exact: true })
    .getByRole('button', { name: /^Trello/ });

  await signIn(page, 'Trello', () => tile.click());
  await expect(tile).toHaveAccessibleName('Trello Connected');
  await page.getByRole('button', { name: /^Connected/ }).click();

  const row = page
    .getByRole('region', { name: 'Connected' })
    .getByRole('listitem')
    .filter({ hasText: 'Trello' });

  await expect(row.getByText('Active')).toBeVisible();
  await expectAccessibleInBothThemes(page);

  const [server] = await shared();
  const { organization } = await api.auth.me();

  await signOutApp(page.request, organization.id, 'trello');
  await api.assistant.syncMcpServer({ id: server?.id ?? '' });
  await page.goto(INTEGRATIONS);

  // What needs someone comes first.
  await expect(
    page.getByRole('region', { name: 'Connected' }).getByRole('listitem').first(),
  ).toContainText('Needs sign-in');
  await expectAccessibleInBothThemes(page);
  await signIn(page, 'Trello', () => row.getByRole('button', { name: 'Reconnect' }).click());
  await expect(row).toHaveCount(1);
  await expect(row.getByText('Active')).toBeVisible();

  // It is the organization's, not the admin's own.
  await page.goto(CONNECTORS);
  await expect(page.getByRole('region', { name: 'Yours' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Disconnect Trello' })).toHaveCount(0);

  await page.goto(INTEGRATIONS);
  await row.getByRole('button', { name: 'Disconnect Trello' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.getByText('Trello disconnected')).toBeVisible();
  await expect(row).toHaveCount(0);
});
