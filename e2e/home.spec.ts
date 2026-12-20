import { ask, connectFakeModel } from './assistantPanel';
import { expect, expectAccessible, test } from './fixtures';

test.beforeEach(connectFakeModel);

test('a member chats with their assistant on Today and finds the chat there again', async ({
  page,
}) => {
  await page.goto('/');

  const main = page.getByRole('main');
  const chat = main.getByRole('region', { name: 'Assistant' });

  await expect(chat.getByRole('heading', { name: 'How can I help?' })).toBeVisible();
  await expect(
    chat.getByRole('button', { name: 'Every Monday at 9:00, summarize new leads' }),
  ).toBeVisible();
  await expect(chat.getByRole('button', { name: 'Select part of the page' })).toBeHidden();
  await expect(main.getByRole('heading', { name: 'AI team' })).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Needs you' })).toBeVisible();
  await expectAccessible(page);

  await ask(chat, 'Hello there');
  await expect(chat.getByText('Hello! How can I help?')).toBeVisible();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('complementary', { name: 'Assistant' })).toBeHidden();
  await expectAccessible(page);

  await page.reload();
  await expect(chat.getByText('Hello! How can I help?')).toBeVisible();
  await expect(chat.getByRole('button', { name: 'Open as a page' })).toHaveAttribute(
    'href',
    /\/assistant\?thread=/,
  );

  await chat.getByRole('button', { name: 'New chat' }).click();
  await expect(chat.getByRole('heading', { name: 'How can I help?' })).toBeVisible();
  await expect(chat.getByRole('textbox', { name: 'Message' })).toBeFocused();
});

test('a question from the search opens the side panel, not the chat on Today', async ({ page }) => {
  await page.goto('/');

  const chat = page.getByRole('main').getByRole('region', { name: 'Assistant' });
  const panel = page.getByRole('complementary', { name: 'Assistant' });

  await expect(chat.getByRole('heading', { name: 'How can I help?' })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('dialog').getByRole('combobox').fill('Hello there');
  await page.getByRole('option', { name: /Hello there/ }).click();

  await expect(panel.getByText('Hello! How can I help?')).toBeVisible();
  await expect(chat.getByRole('heading', { name: 'How can I help?' })).toBeVisible();
});

test('a member adds a tile to Today and takes another off', async ({ page }) => {
  await page.goto('/');

  const main = page.getByRole('main');

  await main.getByRole('button', { name: 'Customize' }).click();

  const catalog = page.getByRole('complementary').filter({ hasText: 'Add widget' });

  const assistant = catalog.getByRole('button', { name: /^Assistant/ });

  await expect(assistant).toBeDisabled();
  await expectAccessible(page);
  await catalog.getByRole('button', { name: /^Latest work/ }).click();
  await main.getByRole('button', { name: 'Remove widget' }).first().click();
  await expect(assistant).toBeEnabled();
  await main.getByRole('button', { name: 'Done' }).click();

  await page.reload();
  await expect(main.getByRole('heading', { name: 'Latest work' })).toBeVisible();
  await expect(main.getByRole('region', { name: 'Assistant' })).toBeHidden();

  await main.getByRole('button', { name: 'Customize' }).click();
  await main.getByRole('button', { name: 'Reset to default' }).click();
  await page.getByRole('alertdialog').getByRole('button').last().click();
  await expect(main.getByRole('heading', { name: 'Latest work' })).toBeHidden();
  await expect(main.getByRole('region', { name: 'Assistant' })).toBeVisible();
});
