import { ask, connectFakeModel, openAssistant } from './assistantPanel';
import { expect, test, unique } from './fixtures';

test.beforeEach(connectFakeModel);

test('a blocked Assistant bell opens notification settings with the permission instructions', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Notification', { value: { permission: 'denied' } });
  });

  const panel = await openAssistant(page);

  await panel.getByRole('button', { name: /Browser notifications are blocked/ }).click();
  await expect(page).toHaveURL(/\/settings\/notifications$/);
  await expect(page.getByText(/Blocked in this browser/)).toBeVisible();
  await expect(page.getByText('Assistant replies', { exact: true })).toBeVisible();
});

test('Assistant alerts the workspace about a reply in another thread and opens it', async ({
  page,
  api,
}) => {
  await page.addInitScript(() => {
    // Chromium headless denies notifications. Capture requests at the desktop API boundary.
    class DesktopAlert extends EventTarget {
      static permission = 'default';
      static async requestPermission() {
        this.permission = 'granted';

        return this.permission;
      }
      close() {
        return undefined;
      }
      constructor(_title: string, options?: NotificationOptions) {
        super();
        window.addEventListener('open-notification', () => {
          if (options?.tag === document.documentElement.dataset['openNotification'])
            this.dispatchEvent(new Event('click'));
        });
        const tags = document.documentElement.dataset;
        tags['notifications'] = [tags['notifications'], options?.tag].filter(Boolean).join(' ');
      }
    }

    Object.defineProperty(window, 'Notification', { value: DesktopAlert });
  });

  const { browser } = await api.notifications.settings();

  try {
    const panel = await openAssistant(page);
    const turnOn = panel.getByRole('button', { name: 'Turn on browser notifications' });

    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith('/notifications/settings') && response.request().method() === 'PUT',
    );

    await turnOn.click();
    expect((await saved).ok()).toBe(true);
    await expect(turnOn).toBeHidden();
    expect((await api.notifications.settings()).browser).toBe(true);

    // Losing the first acknowledgement must not require refocusing the thread.
    await page.route('**/assistant/threads/*/seen', (route) => route.abort(), { times: 1 });

    const seen = page.waitForResponse(
      (response) => response.url().endsWith('/seen') && response.ok(),
    );

    await ask(panel, 'Hello there ' + unique());
    await expect(panel.getByText('Hello! How can I help?')).toBeVisible();
    await seen;

    const prompt = 'Another conversation ' + unique();

    const { threadId } = await api.assistant.send({
      message: { parts: [{ type: 'text', text: prompt }] },
      provider: 'kimi',
      model: 'kimi-k3',
    });

    const notice = async () =>
      (await api.notifications.list({ kind: 'core.assistant.reply', unread: 'true' })).data.find(
        (item) => item.entityId === threadId,
      );

    await expect.poll(notice, { timeout: 15000 }).toBeDefined();
    const id = (await notice())?.id;

    if (!id) throw new Error('Missing notification');
    await expect(page.locator('html')).toHaveAttribute(
      'data-notifications',
      new RegExp('(^| )' + id + '( |$)'),
    );
    await page.evaluate((tag) => {
      document.documentElement.dataset['openNotification'] = tag;
      window.dispatchEvent(new Event('open-notification'));
    }, id);
    await expect(page).toHaveURL(new RegExp('/assistant\\?thread=' + threadId));
    await expect(page.getByText(prompt, { exact: true }).first()).toBeVisible();
    await expect.poll(notice).toBeUndefined();
  } finally {
    await api.notifications.updateSettings({ browser });
  }
});
