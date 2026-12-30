import { expect, expectAccessible, expectAccessibleInBothThemes, test, unique } from './fixtures';

test('a member writes an email broadcast, sends it to a filter and reads its numbers', async ({
  page,
  api,
}) => {
  // Delivery runs in the background at the deployment's pace.
  test.setTimeout(90_000);

  const suffix = unique();
  const group = `bc${suffix}-`;

  await Promise.all(
    ['Ada', 'Grace'].map((name, index) =>
      api.customers.create({
        firstName: `${name} ${suffix}`,
        primaryEmail: `${name.toLowerCase()}-${suffix}@e2e.test`,
        code: `${group}${index}`,
      }),
    ),
  );

  await page.goto('/broadcasts');
  await expect(page.getByRole('button', { name: 'New email' })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'New email' }).click();
  await page.waitForURL(/\/broadcasts\/\w+$/);
  const id = new URL(page.url()).pathname.split('/').at(-1) ?? '';

  // erxes-ui's conditions editor has its own tests; the audience is set through the API here.
  await api.broadcasts.update({
    id,
    filter: { match: 'all', rules: [{ path: 'subject.code', op: 'starts_with', value: group }] },
  });
  await page.reload();
  await expect(page.getByText('Reaches 2 of 2 matching customers')).toBeVisible();

  // Sending saves what is typed first.
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill(`News ${suffix}`);
  await page.getByRole('textbox', { name: 'Subject' }).fill('Hello {{ firstName | friend }}');
  const message = page.getByRole('group', { name: 'Message', exact: true });
  const editor = message.getByRole('textbox', { name: 'Message', exact: true });

  await editor.click();
  await page.keyboard.type('Hi ');
  await message.getByRole('button', { name: 'Insert a field' }).click();
  await page.getByRole('menuitem', { name: 'First name' }).click();
  await editor.focus();
  await page.keyboard.press('End');
  await page.keyboard.type(', read the news.');
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Send now' }).click();
  const confirm = page.getByRole('alertdialog');

  await expect(confirm.getByText('It goes to 2 people and can’t be unsent.')).toBeVisible();
  await confirm.getByRole('button', { name: 'Send now' }).click();

  await expect
    .poll(async () => (await api.broadcasts.get({ id })).status, { timeout: 30_000 })
    .toBe('sent');
  expect((await api.broadcasts.get({ id })).body).toContain('Hi {{ firstName }}, read the news.');
  await page.reload();
  await expect(page.getByRole('link', { name: `Ada ${suffix}` })).toBeVisible();
  await expect(page.getByText('Recipients', { exact: true })).toBeVisible();
  await expectAccessible(page);
});

test('a member adds a table to an email, grows it and paints a row', async ({ page, api }) => {
  const { id } = await api.broadcasts.create({ name: `Table ${unique()}`, channel: 'email' });

  await page.goto(`/broadcasts/${id}`);
  const message = page.getByRole('group', { name: 'Message', exact: true });

  await message.getByRole('textbox', { name: 'Message', exact: true }).click();
  await page.keyboard.type('/table');
  await page.getByText('Add a table.').click();

  // Tab goes to the next cell, and past the last one adds a row.
  for (const text of ['Product', 'Size', 'Price', 'Tea', '100 g', '8,500', 'Jam', '1 l', '9,000']) {
    await page.keyboard.type(text);
    await page.keyboard.press('Tab');
  }

  await page.keyboard.type('Honey');
  await expect(message.getByRole('row')).toHaveCount(4);

  const toolbar = message.getByRole('toolbar', { name: 'Table' });

  await toolbar.getByRole('button', { name: 'Column right' }).click();
  await expect(message.getByRole('columnheader')).toHaveCount(4);
  await page.keyboard.press('Tab');
  await toolbar.getByRole('button', { name: 'Delete column' }).click();
  await expect(message.getByRole('columnheader')).toHaveCount(3);
  await toolbar.getByRole('button', { name: 'Background color' }).click();
  await page.getByRole('button', { name: 'Row', exact: true }).click();
  await page.getByRole('button', { name: '#f0fdf4' }).click();
  await expectAccessible(page);

  // The arrow leaves the table, where text goes on.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.type('See you soon');
  await expect(toolbar).toBeHidden();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  const preview = page.getByRole('document', { name: 'Preview' });

  await expect(preview.getByText('See you soon')).toBeVisible();
  await expect(preview.getByRole('cell', { name: 'Honey' })).toHaveCSS(
    'background-color',
    'rgb(240, 253, 244)',
  );
  await expect(preview.getByRole('columnheader', { name: 'Price' })).toHaveCSS(
    'color',
    'rgb(17, 24, 39)',
  );
  await expectAccessible(page);
});

test('a member keeps an email’s message as a template and starts another email from it', async ({
  page,
  api,
}) => {
  const suffix = unique();
  const name = `Welcome ${suffix}`;
  const source = await api.broadcasts.create({ name: `Source ${suffix}`, channel: 'email' });

  await page.goto(`/broadcasts/${source.id}`);
  const message = page.getByRole('group', { name: 'Message', exact: true });

  await message.getByRole('textbox', { name: 'Message', exact: true }).click();
  await page.keyboard.type(`Welcome aboard ${suffix}.`);
  await message.getByRole('button', { name: 'Templates' }).click();
  await page.getByPlaceholder('Find a template, or name a new one').fill(name);
  await page.getByRole('option', { name: `Save this message as “${name}”` }).click();
  await expect(page.getByText('Saved as a template')).toBeVisible();

  await page.goto('/broadcasts/templates');
  await expect(page.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expectAccessible(page);

  const next = await api.broadcasts.create({ name: `Next ${suffix}`, channel: 'email' });

  await page.goto(`/broadcasts/${next.id}`);
  const empty = page.getByRole('group', { name: 'Message', exact: true });

  await empty.getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('option', { name, exact: true }).click();
  await expect(empty.getByText(`Welcome aboard ${suffix}.`)).toBeVisible();
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await expectAccessible(page);
});

test('a member stops broadcasts to an address by hand and allows it again', async ({ page }) => {
  const address = `quiet-${unique()}@e2e.test`;

  await page.goto('/broadcasts/suppressions');
  await page.getByRole('button', { name: 'Add addresses' }).click();
  await page.getByRole('textbox', { name: 'Emails' }).fill(address);
  await page.getByRole('button', { name: 'Suppress' }).click();

  await page.getByRole('textbox', { name: 'Search addresses' }).fill(address);
  await expect(page.getByText(address)).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Allow again' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Allow again' }).click();
  await expect(page.getByText(address)).toBeHidden();
});

test('dark inline email text stays readable in dark mode while painted headers keep dark ink', async ({
  page,
  api,
}) => {
  const { id } = await api.broadcasts.create({
    name: `Dark ink ${unique()}`,
    channel: 'email',
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { style: 'color: #111827;' },
          content: [{ type: 'text', text: 'Order total: 33,000' }],
        },
        {
          type: 'table',
          attrs: { style: 'width: 100%; border-collapse: collapse;' },
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableHeader',
                  attrs: {
                    style: 'border: 1px solid #e5e7eb; background-color: #f9fafb; color: #111827;',
                  },
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Item' }] }],
                },
              ],
            },
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  attrs: { style: 'border: 1px solid #e5e7eb; color: #1f2937;' },
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Tea' }] }],
                },
              ],
            },
          ],
        },
      ],
    },
  });

  await page.goto(`/broadcasts/${id}`);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveClass(/\bdark\b/u);

  const message = page.getByRole('group', { name: 'Message', exact: true });
  const preview = page.getByRole('document', { name: 'Preview' });

  await expect(message.getByText('Order total: 33,000')).not.toHaveCSS('color', 'rgb(17, 24, 39)');
  await expect(message.getByRole('cell', { name: 'Tea' })).not.toHaveCSS(
    'color',
    'rgb(31, 41, 55)',
  );
  await expect(message.getByRole('columnheader', { name: 'Item' })).toHaveCSS(
    'color',
    'rgb(17, 24, 39)',
  );
  await expect(preview.getByText('Order total: 33,000')).not.toHaveCSS('color', 'rgb(17, 24, 39)');
  await expect(preview.getByRole('columnheader', { name: 'Item' })).toHaveCSS(
    'color',
    'rgb(17, 24, 39)',
  );
  await expectAccessibleInBothThemes(page);
});
