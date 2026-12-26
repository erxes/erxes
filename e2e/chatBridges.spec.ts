import { z } from 'zod';
import { expect, expectAccessible, test, unique } from './fixtures';

test('chat bridge actions follow the integration permission', async ({ page, api }) => {
  const name = `bridge-${unique()}`;
  const channel = await api.chat.create({ name });

  const connection = await api.integrations.connect({
    key: 'webhook',
    name,
    keys: { outgoingUrl: 'https://example.test/webhook' },
  });

  const bridge = await api.chatBridges.create({
    channelId: channel.id,
    connectionId: connection.id,
    name,
    direction: 'outbound',
  });

  await api.chatBridges.update({ id: bridge.id, status: 'paused' });

  const details = page.getByRole('complementary', { name: 'Details' });
  const connect = details.getByRole('button', { name: 'Connect an app' });
  const actions = details.getByRole('button', { name: 'Bridge actions' });
  const disconnect = page.getByRole('menuitem', { name: 'Disconnect' });
  const send = page.getByRole('menuitem', { name: 'Send a test message' });
  const resume = page.getByRole('menuitem', { name: 'Resume' });

  const openApps = async () => {
    await page.goto(`/chat/${channel.id}`);
    await page.getByRole('button', { name: 'Details' }).click();
    await details.getByRole('tab', { name: 'Apps' }).click();
  };

  await openApps();
  await expect(connect).toBeVisible();
  await actions.click();
  await expect(resume).toBeVisible();
  await expect(send).toBeVisible();

  await page.route('**/core/v1/auth/me', async (route) => {
    const response = await route.fetch();

    const session = z
      .looseObject({ permissions: z.array(z.string()) })
      .parse(await response.json());

    await route.fulfill({
      response,
      json: {
        ...session,
        permissions: session.permissions.filter((p) => p !== 'integrations.manage'),
      },
    });
  });

  await openApps();
  await actions.click();
  await expect(disconnect).toBeVisible();
  await expect(connect).toBeHidden();
  await expect(resume).toBeHidden();
  await expect(send).toBeHidden();
  await expectAccessible(page);
});
