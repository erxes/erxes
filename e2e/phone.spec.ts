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
