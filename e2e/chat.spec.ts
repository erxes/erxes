import { expect, expectAccessible, test, unique } from './fixtures';

test('a member chats in a channel: sends, reacts, and replies in a thread', async ({
  page,
  api,
}) => {
  const name = `launch-${unique()}`;
  const channel = await api.chat.create({ name, description: 'Launch plans' });

  await page.goto(`/chat/${channel.id}`);
  await expect(page.getByRole('heading', { name: `Welcome to #${name}` })).toBeVisible();
  await expectAccessible(page);

  const composer = page.getByRole('textbox', { name: `Message #${name}` });

  await composer.fill('Ship it on **Friday**?');
  await composer.press('Enter');
  await expect(page.getByText('Ship it on')).toBeVisible();
  await expect(composer).toHaveValue('');

  const message = page.locator('[id^="message-"]').filter({ hasText: 'Ship it on' });

  await message.hover();
  await message.getByRole('button', { name: 'React with 👍' }).click();
  await expect(message.getByRole('button', { name: /reacted with 👍/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await message.hover();
  await message.getByRole('button', { name: 'Reply in thread' }).click();
  const thread = page.getByRole('complementary', { name: 'Thread' });
  const reply = thread.getByRole('textbox', { name: 'Reply…' });

  await reply.fill('Friday works');
  await reply.press('Enter');
  await expect(thread.getByText('Friday works')).toBeVisible();
  await expect(message.getByRole('button', { name: /1 reply/ })).toBeVisible();
  await expectAccessible(page);

  // What was said stays after a reload, and the thread opens again from the address.
  await page.reload();
  await expect(page.getByRole('log').getByText('Ship it on')).toBeVisible();
  await expect(thread.getByText('Friday works')).toBeVisible();
});

test('a member creates a channel and opens its details', async ({ page }) => {
  const name = `team-${unique()}`;

  await page.goto('/chat');
  await page.getByRole('button', { name: 'Create a channel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create a channel' });

  await dialog.getByRole('textbox', { name: 'Name' }).fill(name);
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Create channel' }).click();
  await expect(page.getByRole('heading', { name: `Welcome to #${name}` })).toBeVisible();
  await expect(page.getByRole('link', { name })).toBeVisible();

  await page.getByRole('button', { name: 'Details' }).click();
  await expect(page.getByRole('complementary', { name: 'Details' })).toBeVisible();
  await expectAccessible(page);
});
