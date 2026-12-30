import { expect, expectAccessible, test, unique } from './fixtures';

test('a member starts an automation’s email from a template, and a customer gets it', async ({
  page,
  api,
}) => {
  const suffix = unique();

  await api.emailTemplates.create({
    name: `Welcome ${suffix}`,
    content: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Welcome aboard, ' },
            { type: 'variable', attrs: { id: 'firstName', fallback: 'friend' } },
            { type: 'text', text: ' {{ lastName | newcomer }}.' },
          ],
        },
      ],
    },
  });

  const { id } = await api.automations.create({
    name: `Email ${suffix}`,
    definition: {
      trigger: {
        kind: 'event',
        event: 'core.customer.created',
        conditions: {
          match: 'all',
          rules: [{ path: 'subject.firstName', op: 'eq', value: `Ada ${suffix}` }],
        },
      },
      steps: [
        {
          id: 'mail',
          type: 'action',
          action: 'core.email.send',
          input: { to: 'subject', subject: 'Welcome', body: '' },
        },
      ],
    },
  });

  await page.goto(`/automations/${id}`);
  await page.getByRole('button', { name: /^Do this Send an email/i }).click();

  const message = page.getByRole('group', { name: 'Message', exact: true });

  await message.getByRole('button', { name: 'Templates' }).click();
  await expect(page.getByPlaceholder('Search templates')).toBeVisible();
  await page.getByRole('option', { name: `Welcome ${suffix}`, exact: true }).click();
  await expect(message.getByText('Welcome aboard,')).toContainText('First name');
  await expect(message.getByText('Welcome aboard,')).toContainText('Last name');

  await message.getByRole('textbox', { name: 'Message', exact: true }).press('End');
  await page.keyboard.type(' Reach you at ');
  await message.getByRole('button', { name: 'Insert data' }).click();
  await page.getByRole('option', { name: /^Email/ }).click();
  await expect(message.getByText('Reach you at')).toContainText('Email');
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Turn on' }).click();
  await expect(page.getByText('Live', { exact: true })).toBeVisible();

  const primaryEmail = `ada-${suffix}@e2e.test`;

  await api.customers.create({ firstName: `Ada ${suffix}`, primaryEmail });

  await expect
    .poll(async () => (await api.automations.runs({ id })).data[0]?.status, { timeout: 20_000 })
    .toBe('succeeded');

  const [run] = (await api.automations.runs({ id })).data;

  expect((await api.automations.run({ runId: run?.id ?? '' })).steps[0]?.input).toMatchObject({
    body: `Welcome aboard, Ada ${suffix} newcomer. Reach you at ${primaryEmail}`,
  });
});

const WIDE_COLUMNS = [
  'ProductSKU',
  'CategoryName',
  'QuantityOrdered',
  'UnitPriceMNT',
  'DiscountRate',
  'LineSubtotalMNT',
];

const wideCell = (type: 'tableHeader' | 'tableCell', text: string) => ({
  type,
  attrs: { style: 'min-width: 140px; white-space: nowrap; padding: 8px;' },
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

const wideTableDoc = () => ({
  type: 'doc',
  content: [
    {
      type: 'table',
      content: [
        { type: 'tableRow', content: WIDE_COLUMNS.map((label) => wideCell('tableHeader', label)) },
        {
          type: 'tableRow',
          content: WIDE_COLUMNS.map((_, index) => wideCell('tableCell', `Value-${index + 1}`)),
        },
      ],
    },
  ],
});

test('a member scrolls a wide email table horizontally and expands the inspector and editor', async ({
  page,
  api,
}) => {
  const { id } = await api.automations.create({
    name: `Wide email ${unique()}`,
    definition: {
      trigger: { kind: 'event', event: 'core.payment.paid' },
      steps: [
        {
          id: 'mail',
          type: 'action',
          action: 'core.email.send',
          input: { to: 'buyer@e2e.test', subject: 'Receipt', body: wideTableDoc() },
        },
      ],
    },
  });

  await page.goto(`/automations/${id}`);
  await page.getByRole('button', { name: /^Do this Send an email/i }).click();

  const message = page.getByRole('group', { name: 'Message', exact: true });
  const frame = message.locator('[data-mly-editor-body]');

  await expect(frame).toBeVisible();

  const scroll = await frame.evaluate((node) => {
    node.scrollLeft = 200;

    return {
      scrollWidth: node.scrollWidth,
      clientWidth: node.clientWidth,
      scrollLeft: node.scrollLeft,
    };
  });

  expect(scroll.scrollWidth).toBeGreaterThan(scroll.clientWidth);
  expect(scroll.scrollLeft).toBeGreaterThan(0);

  const inspector = page.locator('aside').last();
  const narrowWidth = (await inspector.boundingBox())?.width ?? 0;

  await page.getByRole('button', { name: 'Expand panel' }).click();
  await expect(page.getByRole('button', { name: 'Collapse panel' })).toBeVisible();
  expect((await inspector.boundingBox())?.width ?? 0).toBeGreaterThan(narrowWidth);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Collapse panel' }).click();

  await message.getByRole('button', { name: 'Expand editor' }).click();
  const dialog = page.getByRole('dialog', { name: 'Message' });

  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Collapse editor' })).toBeFocused();
  await expect(dialog.getByText('LineSubtotalMNT')).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  await expectAccessible(page);

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(message.getByRole('button', { name: 'Expand editor' })).toBeFocused();
  await expect(message).toBeVisible();
});

test('a member adds an order’s lines as one table, and every line gets its row', async ({
  page,
  api,
}) => {
  const { id } = await api.automations.create({
    name: `Order lines ${unique()}`,
    definition: {
      trigger: { kind: 'event', event: 'core.payment.paid' },
      steps: [
        {
          id: 'mail',
          type: 'action',
          action: 'core.email.send',
          input: { to: 'buyer@e2e.test', subject: 'Order', body: '' },
        },
      ],
    },
  });

  await page.goto(`/automations/${id}`);
  await page.getByRole('button', { name: /^Do this Send an email/i }).click();

  const message = page.getByRole('group', { name: 'Message', exact: true });

  await message.getByRole('button', { name: 'Insert data' }).click();
  await page.getByRole('option', { name: 'Lines', exact: true }).click();

  const rows = message.getByRole('row');

  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Product');
  await rows.nth(1).getByRole('cell').first().click();
  await expect(message.getByText('This row repeats for every item in the list')).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(async () => JSON.stringify((await api.automations.get({ id })).definition))
    .toContain('event.payload.lines.*.unitPrice');

  const { trace } = await api.automations.test({
    id,
    payload: {
      currency: 'MNT',
      lines: Array.from({ length: 14 }, (_, index) => ({
        name: `Product-${index + 1}.`,
        quantity: 1,
        unitPrice: 3_300_000,
        amount: 3_300_000,
      })),
    },
  });

  await page.setContent(trace[0]?.html ?? '');
  await expect(page.getByText(/^Product-\d+\.$/)).toHaveCount(14);
  await expect(page.getByText('33,000.00', { exact: true })).toHaveCount(28);
  await expect(page.getByText('33,000.00', { exact: true }).first()).toHaveCSS(
    'text-align',
    'right',
  );
});
