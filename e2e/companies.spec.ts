import { expect, expectAccessible, test, unique } from './fixtures';

test('a member links a contact to a company', async ({ page, api }) => {
  const suffix = unique();
  const company = await api.companies.create({ primaryName: `Analytical Engines ${suffix}` });
  const customer = await api.customers.create({ firstName: `Charles ${suffix}` });

  await page.goto(`/contacts/customers/${customer.id}`);
  await page.getByRole('button', { name: 'Link a company' }).click();
  await page.keyboard.type(`Analytical Engines ${suffix}`);
  await page.getByRole('option', { name: `Analytical Engines ${suffix}` }).click();
  // The person lists the company, and their timeline's link entry names it.
  await expect(page.getByRole('link', { name: `Analytical Engines ${suffix}` })).toHaveCount(2);
  await expectAccessible(page);

  await expect
    .poll(async () =>
      (await api.customers.companies({ id: customer.id })).data.map((row) => row.id),
    )
    .toEqual([company.id]);

  // The company lists the person too, and its timeline's link entry names them.
  await page.goto(`/contacts/companies/${company.id}`);
  await expect(page.getByRole('link', { name: `Charles ${suffix}` })).toHaveCount(2);
  await expectAccessible(page);

  // One click on the name opens the person over the company; the company's name leads back.
  await page.goto(`/contacts/companies?panel=/detail/core:company/${company.id}`);

  const panel = page
    .getByRole('complementary')
    .filter({ has: page.getByRole('tab', { name: 'Detail' }) });

  await panel
    .getByRole('link', { name: `Charles ${suffix}` })
    .first()
    .click();
  await expect(panel.getByRole('heading', { name: `Charles ${suffix}` })).toBeVisible();
  await expectAccessible(page);
  await panel.getByRole('button', { name: `Analytical Engines ${suffix}` }).click();
  await expect(panel.getByRole('heading', { name: `Analytical Engines ${suffix}` })).toBeVisible();
});
