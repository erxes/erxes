import type { Page } from '@playwright/test';
import { ask, connectFakeModel, openAssistant } from './assistantPanel';
import { hire } from './employee';
import { expect, expectAccessible, test, unique } from './fixtures';

test.beforeEach(connectFakeModel);

/** Home, its side panel, and the catalog the member picks tiles from. */
const homeOf = (page: Page) => ({
  main: page.getByRole('main'),
  panel: page.getByRole('complementary', { name: 'Assistant' }),
  catalog: page.getByRole('complementary').filter({ hasText: 'Add widget' }),
});

test('a member asks on Home, and Home becomes the chat until they start over', async ({ page }) => {
  const { main, panel } = homeOf(page);
  const box = main.getByRole('textbox', { name: 'Message' });

  await page.goto('/');
  await expect(main.getByRole('button', { name: 'Customize' })).toBeVisible();
  await expect(box).toBeVisible();
  await expectAccessible(page);

  await ask(main, 'Hello there');
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
  await expect(page).toHaveURL(/\/\?chat=/);
  await expect(panel).toBeHidden();
  await expectAccessible(page);

  await page.reload();
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
  await expect(main.getByRole('link', { name: 'Open as a page' })).toHaveAttribute(
    'href',
    /\/assistant\?thread=/,
  );

  await main.getByRole('button', { name: 'New chat' }).click();
  await expect(page).toHaveURL('/');
  await expect(main.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goBack();
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
});

test('a question from Home stays out of the open side panel', async ({ page }) => {
  const { main } = homeOf(page);
  const panel = await openAssistant(page);

  await expect(panel.getByRole('heading', { name: 'How can I help?' })).toBeVisible();
  await ask(main, 'Hello there');
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'How can I help?' })).toBeVisible();
});

test('a member asks an AI employee by its face, in their own chat with it', async ({
  page,
  api,
}) => {
  const name = `Sara${unique()}`;
  const { id } = await hire(api, name);

  const { main } = homeOf(page);

  await page.goto('/');
  const more = main.getByRole('button', { name: /in the AI team$/ });

  await expect(main.getByRole('group', { name: 'Who to ask' })).toBeVisible();

  if (await more.isVisible()) await more.click();

  await main.getByRole('button', { name: `Ask ${name}` }).click();
  await expect(main.getByText('Only you see this chat')).toBeVisible();
  await expectAccessible(page);

  await ask(main, 'Hello there');
  await expect(page).toHaveURL(`/ai-team/${id}`);
  await expect(main.getByText('Hello there')).toBeVisible();
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
});

test('a member puts their chat on Home as a tile and finds it there again', async ({ page }) => {
  const { main, panel, catalog } = homeOf(page);
  const chat = main.getByRole('region', { name: 'Assistant' });

  await page.goto('/');
  await main.getByRole('button', { name: 'Customize' }).click();
  await catalog.getByRole('button', { name: /^Assistant/ }).click();
  await expect(catalog.getByRole('button', { name: /^Assistant/ })).toBeDisabled();
  await expectAccessible(page);
  await main.getByRole('button', { name: 'Done' }).click();
  await expect(chat.getByRole('heading', { name: 'How can I help?' })).toBeVisible();
  await expect(chat.getByRole('button', { name: 'Select part of the page' })).toBeHidden();

  await ask(chat, 'Hello there');
  await expect(chat.getByText('Hello! How can I help?')).toBeVisible();
  await expect(panel).toBeHidden();
  await expectAccessible(page);

  await page.reload();
  await expect(chat.getByText('Hello! How can I help?')).toBeVisible();
  await chat.getByRole('button', { name: 'New chat' }).click();
  await expect(chat.getByRole('textbox', { name: 'Message' })).toBeFocused();
});

test('a member adds a tile to Home and takes it off', async ({ page }) => {
  const { main, catalog } = homeOf(page);
  const team = main.getByRole('heading', { name: 'AI team' });

  await page.goto('/');
  await main.getByRole('button', { name: 'Customize' }).click();
  await catalog.getByRole('button', { name: /^AI team/ }).click();
  await main.getByRole('button', { name: 'Done' }).click();

  await page.reload();
  await expect(team).toBeVisible();

  await main.getByRole('button', { name: 'Customize' }).click();
  await main.getByRole('button', { name: 'Reset to default' }).click();
  await page.getByRole('alertdialog').getByRole('button').last().click();
  await expect(team).toBeHidden();
  await expect(main.getByRole('textbox', { name: 'Message' })).toBeVisible();
});
