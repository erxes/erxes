import { expect, expectAccessible, test, unique } from './fixtures';

test('a member adds a product with its category’s next code, a short name, barcodes and a sub unit', async ({
  page,
  api,
}) => {
  const suffix = unique();
  const category = await api.productCategories.create({ name: `Drinks ${suffix}` });

  await api.products.create({
    kind: 'goods',
    name: `Cola ${suffix}`,
    code: `D${suffix}-009`,
    categoryId: category.id,
  });

  await page.goto('/products');
  await page.getByRole('button', { name: 'Add product C', exact: true }).click();

  // The category suggests the code after its highest; the check button takes it.
  await page.getByRole('button', { name: /^Category/ }).click();
  await page.getByRole('option', { name: `Drinks ${suffix}` }).click();
  await page.getByRole('button', { name: `Use D${suffix}-010` }).click();
  await expect(page.getByRole('textbox', { name: 'Code' })).toHaveValue(`D${suffix}-010`);

  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(`Green tea 100 g ${suffix}`);
  await page.getByRole('textbox', { name: 'Short name' }).fill('Tea');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Create product' }).click();

  // Two barcodes: the first shows, the rest count.
  await page.getByRole('button', { name: /^Barcodes/ }).click();

  const barcode = page.getByPlaceholder('Add a barcode, then Enter');

  await barcode.fill(`48${suffix}1`);
  await barcode.press('Enter');
  await barcode.fill(`48${suffix}2`);
  await barcode.press('Enter');
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(page.getByText('+1')).toBeVisible();

  // A box of 12: typing either side fills the other.
  await page.getByRole('button', { name: 'Add a sub unit' }).click();
  await page.getByRole('textbox', { name: 'Sub unit' }).fill('box');
  await page.getByRole('textbox', { name: /How many .* in one$/ }).fill('12');
  await expect(page.getByRole('textbox', { name: /How many box in one/ })).toHaveValue('0.083333');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(/1 box = 12 /)).toBeVisible();

  // It all stays after a reload, and the API reads it back.
  await page.reload();
  await expect(page.getByText(/1 box = 12 /)).toBeVisible();

  const [saved] = (await api.products.list({ search: `48${suffix}2` })).data;

  expect(saved).toMatchObject({
    code: `D${suffix}-010`,
    shortName: 'Tea',
    barcodes: [`48${suffix}1`, `48${suffix}2`],
    subUnits: [{ unit: 'box', ratio: 12 }],
  });
});

test('a barcode another product has is kept, and the filter lists both', async ({ page, api }) => {
  const suffix = unique();
  const shared = `49${suffix}`;

  await api.products.create({ kind: 'goods', name: `Water ${suffix}`, barcodes: [shared] });

  const box = await api.products.create({ kind: 'goods', name: `Water box ${suffix}` });

  await page.goto(`/products/${box.id}`);
  await page.getByRole('button', { name: /^Barcodes/ }).click();

  const barcode = page.getByPlaceholder('Add a barcode, then Enter');

  await barcode.fill(shared);
  await barcode.press('Enter');
  await expect
    .poll(async () => (await api.products.get({ id: box.id })).barcodes)
    .toEqual([shared]);
  await expectAccessible(page);

  const listed = await api.products.list({
    search: suffix,
    filter: JSON.stringify({
      match: 'all',
      rules: [{ path: 'subject.duplicatedBarcodes', op: 'eq', value: true }],
    }),
  });

  expect(listed.data.map((product) => product.name).toSorted()).toEqual(
    [`Water ${suffix}`, `Water box ${suffix}`].toSorted(),
  );
});
