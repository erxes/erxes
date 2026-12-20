import { expect, expectAccessible, test, unique } from './fixtures';

test('a member chats in a channel: sends, reacts, and replies in a thread', async ({
  page,
  api,
}) => {
  const name = `launch-${unique()}`;
  const channel = await api.chat.create({ name, description: 'Launch plans' });

  // A mention's link opens the conversation in the chat panel, over the page.
  await page.goto(`/chat/${channel.id}`);
  const dock = page.getByRole('complementary', { name: 'Chat', exact: true });

  await expect(dock.getByRole('heading', { name: `Welcome to #${name}` })).toBeVisible();
  await expect(page).not.toHaveURL(/\/chat/);
  await expect(page.getByRole('button', { name: 'Chat', exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expectAccessible(page);

  const composer = dock.getByRole('textbox', { name: `Message #${name}` });

  await composer.fill('Ship it on **Friday**?');
  await composer.press('Enter');
  await expect(dock.getByText('Ship it on')).toBeVisible();
  await expect(composer).toHaveValue('');

  const message = dock.locator('[id^="message-"]').filter({ hasText: 'Ship it on' });

  await message.hover();
  await message.getByRole('button', { name: 'React with 👍' }).click();
  await expect(message.getByRole('button', { name: /reacted with 👍/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await message.hover();
  await message.getByRole('button', { name: 'Reply in thread' }).click();
  const thread = dock.getByRole('complementary', { name: 'Thread' });
  const reply = thread.getByRole('textbox', { name: 'Reply…' });

  await reply.fill('Friday works');
  await reply.press('Enter');
  await expect(thread.getByText('Friday works')).toBeVisible();
  await expectAccessible(page);

  // The panel keeps its place through a reload: the conversation and its open thread.
  await page.reload();
  await expect(thread.getByText('Friday works')).toBeVisible();
  await thread.getByRole('button', { name: 'Back to the conversation' }).click();
  await expect(message.getByRole('button', { name: /1 reply/ })).toBeVisible();
});

test('a member opens chat from the top bar and creates a channel', async ({ page }) => {
  const name = `team-${unique()}`;

  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Chat', exact: true });

  await toggle.click();
  const dock = page.getByRole('complementary', { name: 'Chat', exact: true });

  await dock.getByRole('button', { name: 'Create a channel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create a channel' });

  await dialog.getByRole('textbox', { name: 'Name' }).fill(name);
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Create channel' }).click();
  await expect(dock.getByRole('heading', { name: `Welcome to #${name}` })).toBeVisible();

  await dock.getByRole('button', { name: 'Details' }).click();
  await expect(dock.getByRole('complementary', { name: 'Details' })).toBeVisible();
  await expectAccessible(page);

  // Back in the list, the new channel is there; the top bar's button closes the panel.
  await dock.getByRole('button', { name: 'Back to the conversation' }).click();
  await dock.getByRole('button', { name: 'All conversations' }).click();
  await expect(dock.getByRole('button', { name })).toBeVisible();
  await toggle.click();
  await expect(dock).toBeHidden();
});

test("a channel opens on its own page from Home's rail, where a new one starts too", async ({
  page,
  api,
}) => {
  const name = `rail-${unique()}`;
  const channel = await api.chat.create({ name, description: 'Opened from the rail' });
  const main = page.getByRole('main');

  await page.goto('/');
  await page.getByRole('link', { name }).click();
  await expect(page).toHaveURL(`/channels/${channel.id}`);
  await expect(main.getByRole('heading', { name: `Welcome to #${name}` })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Close' })).toBeHidden();
  await expect(main.getByRole('button', { name: 'Full screen' })).toBeHidden();
  await expectAccessible(page);

  const composer = main.getByRole('textbox', { name: `Message #${name}` });

  await composer.fill('Plans for Friday');
  await composer.press('Enter');

  const message = main.locator('[id^="message-"]').filter({ hasText: 'Plans for Friday' });

  await message.hover();
  await message.getByRole('button', { name: 'Reply in thread' }).click();
  await expect(main.getByRole('complementary', { name: 'Thread' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/channels/${channel.id}\\?thread=`));
  await expectAccessible(page);

  // The page keeps its place to itself: the chat panel still opens on its list.
  await page.getByRole('button', { name: 'Chat', exact: true }).click();

  const dock = page.getByRole('complementary', { name: 'Chat', exact: true });

  await expect(dock.getByRole('button', { name: 'Browse channels' })).toBeVisible();
  await page.getByRole('button', { name: 'Chat', exact: true }).click();

  await page.getByRole('button', { name: 'New channel' }).click();

  const dialog = page.getByRole('dialog', { name: 'Create a channel' });

  await dialog.getByRole('textbox', { name: 'Name' }).fill(`${name}-b`);
  await dialog.getByRole('button', { name: 'Create channel' }).click();
  await expect(main.getByRole('heading', { name: `Welcome to #${name}-b` })).toBeVisible();
  await expect(page.getByRole('link', { name: `${name}-b` })).toBeVisible();
  await expect(dock).toBeHidden();
});

test('a channel connects to apps through Integrations, and Settings › Chat lists them', async ({
  page,
  api,
}) => {
  const name = `apps-${unique()}`;
  const channel = await api.chat.create({ name });

  await page.goto(`/chat/${channel.id}`);
  const dock = page.getByRole('complementary', { name: 'Chat', exact: true });

  await dock.getByRole('button', { name: 'Details' }).click();
  await dock.getByRole('tab', { name: 'Apps' }).click();
  await dock.getByRole('button', { name: 'Connect an app' }).click();
  await dock.getByRole('button', { name: /Discord/ }).click();
  // Not connected yet: the way to Integrations, where the tokens go once.
  await expect(dock.getByRole('link', { name: 'Open Discord in Integrations' })).toBeVisible();
  await expectAccessible(page);

  await page.goto('/settings/chat');
  await expect(page.getByRole('heading', { name: 'Connected apps' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Message history' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Every AI employee answers' })).toBeChecked();
  await expectAccessible(page);
});
