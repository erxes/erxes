import { hire } from './employee';
import { expect, expectAccessible, test, unique } from './fixtures';

const PHONE = { width: 375, height: 812 };

test.use({ viewport: PHONE });

test('on a phone the menu closes on the page it opens', async ({ page }) => {
  await page.goto('/contacts/customers');

  await page.getByRole('button', { name: 'Open sidebar' }).click();

  const menu = page.getByRole('dialog');

  await menu.locator('a[href="/contacts/companies"]').click();

  await expect(page).toHaveURL(/\/contacts\/companies$/u);
  await expect(menu).toBeHidden();
  await expectAccessible(page);
});

test('on a phone the tabs at its foot lead to the team, the chats and the apps', async ({
  page,
  api,
}) => {
  const name = `Sara${unique()}`;

  await hire(api, name);

  const favorite = await api.favorites.add({
    path: '/contacts/companies',
    label: `Companies ${unique()}`,
  });

  await page.goto('/');

  const tabs = page.getByRole('navigation', { name: 'Main pages' });
  const chat = page.getByRole('complementary', { name: 'Chat', exact: true });

  await expect(tabs.getByRole('link', { name: /^Today/ })).toHaveAttribute('aria-current', 'page');
  await expectAccessible(page);

  await tabs.getByRole('link', { name: 'AI team' }).click();
  await expect(page).toHaveURL('/ai-team');
  await expect(page.getByRole('main').getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expectAccessible(page);

  // Chat covers the page and leaves the tabs in sight; a second press closes the conversation.
  const chats = tabs.getByRole('button', { name: 'Chats' });

  await chats.click();
  await chat.getByRole('button', { name: 'general' }).click();
  await expect(chat.getByRole('textbox', { name: 'Message #general' })).toBeInViewport({
    ratio: 1,
  });
  await expectAccessible(page);
  await chats.click();
  await expect(chat.getByRole('button', { name: 'Search chats and messages' })).toBeVisible();

  await tabs.getByRole('button', { name: 'Apps' }).click();
  await page.getByRole('button', { name: 'Products' }).click();
  await expect(page).toHaveURL(/\/products/u);
  await expect(chat).toBeHidden();

  // A favorite gets the chat out of its way too.
  await chats.click();
  await expect(chat).toBeVisible();
  await tabs.getByRole('button', { name: 'Apps' }).click();
  await page.getByRole('link', { name: favorite.label }).click();
  await expect(page).toHaveURL(/\/contacts\/companies/u);
  await expect(chat).toBeHidden();

  await api.favorites.remove({ id: favorite.id });
});

test('on a phone the customers list scrolls past its names, and the bulk bar fits the screen', async ({
  page,
  api,
}) => {
  const ada = `Ada ${unique()}`;
  const grace = `Grace ${unique()}`;

  await api.customers.create({ firstName: ada });
  await api.customers.create({ firstName: grace });

  await page.goto('/contacts/customers');

  const adaRow = page.getByRole('row', { name: new RegExp(ada, 'u') });

  await expect(adaRow).toBeVisible();

  // Scrolled to its far side, the list shows the columns the pinned ones used to cover.
  const name = adaRow.getByText(ada);

  await expect(name).toBeInViewport();
  await name.hover();
  await page.mouse.wheel(PHONE.width * 4, 0);
  await expect(name).not.toBeInViewport();

  await page.mouse.wheel(-PHONE.width * 4, 0);

  for (const row of [ada, grace]) {
    await page
      .getByRole('row', { name: new RegExp(row, 'u') })
      .getByRole('checkbox')
      .check();
  }

  const bar = page.getByRole('dialog', { name: 'Actions for the selected records' });

  await expect(bar).toBeInViewport({ ratio: 1 });
  await expect(bar.getByRole('button', { name: /^Merge/u })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(PHONE.width);
  await expectAccessible(page);
});
