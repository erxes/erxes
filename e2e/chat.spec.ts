import { hire } from './employee';
import { openPicker } from './picker';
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

  const message = dock.locator('[id^="message-"]').filter({ hasText: 'Ship it on' });

  await expect(message).toBeVisible();
  await expect(composer).toHaveValue('');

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
  const answer = thread.locator('[id^="message-"]').filter({ hasText: 'Friday works' });

  await expect(answer).toBeVisible();
  await expectAccessible(page);

  // The panel keeps its place through a reload: the conversation and its open thread.
  await page.reload();
  await expect(answer).toBeVisible();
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

test('a member files a channel under a category of their own, and folds it', async ({
  page,
  api,
}) => {
  const name = `deal-${unique()}`;
  const category = `Clients ${unique()}`;

  await api.chat.create({ name });
  await page.goto('/');
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  const dock = page.getByRole('complementary', { name: 'Chat', exact: true });

  await dock.getByRole('button', { name: 'New category' }).click();
  const dialog = page.getByRole('dialog', { name: 'New category' });

  await dialog.getByRole('textbox', { name: 'Name' }).fill(category);
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Create category' }).click();

  const row = dock.getByRole('listitem').filter({ hasText: name });

  await row.hover();
  await row.getByRole('button', { name: 'Conversation menu' }).click();
  await page.getByRole('menuitem', { name: category }).click();

  // Filed: the channel sits under the category, which folds it away.
  const header = dock.getByRole('button', { name: category, exact: true });

  const section = dock
    .locator('[data-sidebar="group"]')
    .filter({ has: page.getByRole('button', { name: category, exact: true }) });

  await expect(section.getByRole('button', { name, exact: true })).toBeVisible();
  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await expect(dock.getByRole('button', { name, exact: true })).toBeHidden();
  await expectAccessible(page);
});

test('a member sends a part of the page, and opening it goes back to that part', async ({
  page,
  api,
}) => {
  test.setTimeout(60_000);

  const name = `deals-${unique()}`;
  const customer = `Nomin ${unique()}`;
  const second = `Oyun ${unique()}`;

  await api.customers.create({ firstName: second });
  const channel = await api.chat.create({ name });

  await api.customers.create({ firstName: customer });
  await page.goto('/contacts/customers');
  const row = page.getByRole('row').filter({ hasText: customer });

  await expect(row).toBeVisible();
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  const dock = page.getByRole('complementary', { name: 'Chat', exact: true });

  await dock.getByRole('button', { name: channel.name ?? name, exact: true }).click();

  const composer = dock.getByRole('textbox', { name: `Message #${name}` });

  await composer.fill('Compare these two');
  const { tab, bar } = await openPicker(page, dock);

  const pick = (text: string) =>
    page
      .getByRole('row')
      .filter({ hasText: text })
      .click({ position: { x: 16, y: 16 } });

  await expect(page.locator('#chat-dock')).toBeHidden();
  await expect(tab).toHaveAccessibleName('Select from Contacts');
  await pick(customer);
  await expect(bar.getByText('1 / 3')).toBeVisible();
  await pick(customer);
  await expect(bar.getByText('0 / 3')).toBeVisible();
  await pick(customer);
  await pick(second);
  await expect(bar.getByText('2 / 3')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(tab).toBeHidden();

  const tray = dock.getByRole('list', { name: 'Parts of the page to send' });

  await expect(composer).toHaveValue('Compare these two');
  await expect(composer).toBeFocused();
  await expect(tray.getByRole('listitem', { name: customer })).toBeVisible();
  await expect(tray.getByRole('listitem', { name: second })).toBeVisible();
  await expect(tray.getByRole('img')).toHaveCount(2);
  await dock.getByRole('button', { name: 'Send', exact: true }).click();

  const card = dock
    .getByRole('list', { name: 'Parts of the page', exact: true })
    .getByRole('button', { name: customer });

  await expect(card).toBeVisible();
  await expectAccessible(page);

  // From another page, the card goes back to Contacts and outlines the row.
  await page.getByRole('link', { name: 'E2E Org' }).click();
  await expect(page).not.toHaveURL(/\/contacts/);
  await card.click();
  await expect(page).toHaveURL(/\/contacts\/customers/);
  await expect(page.locator('[data-section-outline]')).toBeVisible();
});

test('an employee DM keeps its draft while the member selects in an erxes tab or cancels', async ({
  page,
  api,
}) => {
  test.setTimeout(60_000);

  const name = `Tsolmon ${unique()}`;
  const { id } = await hire(api, name);
  const main = page.getByRole('main');
  const composer = main.getByRole('textbox', { name: `Message ${name}` });
  const tray = main.getByRole('list', { name: 'Parts of the page to send' });

  const products = page.getByRole('tab', { name: 'Products' });
  const add = page.getByRole('button', { name: /^Add Customer/ });

  await page.goto('/products');
  await expect(products).toBeVisible();
  await page.goto('/contacts/customers');
  await expect(add).toBeVisible();
  await page.goto(`/ai-team/${id}`);
  await composer.fill('Check these customers');
  const { tab, bar } = await openPicker(page, main);

  // The app used last, with the top bar still there and no chat to select from.
  await expect(tab).toHaveAccessibleName('Select from Contacts');
  await expect(composer).toHaveCount(0);
  await add.click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(bar.getByText('1 / 3')).toBeVisible();
  await expectAccessible(page);

  // Another app's tab changes the page and keeps what is selected.
  await products.click();
  await expect(page).toHaveURL(/\/products/);
  await expect(tab).toHaveAccessibleName('Select from Products');
  await page
    .getByRole('button', { name: /^Add product/ })
    .first()
    .click();
  await expect(bar.getByText('2 / 3')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/ai-team/${id}`);
  await expect(tab).toBeHidden();
  await expect(composer).toHaveValue('Check these customers');
  await expect(composer).toBeFocused();
  await expect(tray.getByRole('img')).toHaveCount(2);

  const again = await openPicker(page, main);

  await expect(again.bar.getByText('0 / 1')).toBeVisible();
  await add.click();
  await expect(again.bar.getByText('1 / 1')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(`/ai-team/${id}`);
  await expect(composer).toHaveValue('Check these customers');
  await expect(tray.getByRole('listitem')).toHaveCount(2);

  // The browser's Back cancels too.
  await openPicker(page, main);
  await expect(add).toBeVisible();
  await page.goBack();
  await expect(tab).toBeHidden();
  await expect(composer).toHaveValue('Check these customers');
  await expect(tray.getByRole('listitem')).toHaveCount(2);
});
