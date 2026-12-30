import type { Page } from '@playwright/test';
import { type coreClient, expect, expectAccessible, test, unique } from './fixtures';

const seedPaymentAutomation = async (
  api: ReturnType<typeof coreClient>,
  suffix: string,
  ref: string,
) => {
  await api.payments.recordPayment({
    amount: 25_000,
    currency: 'MNT',
    description: `Order ${suffix}`,
    referenceType: 'order',
    referenceId: ref,
    method: 'cash',
    taxReceipt: false,
    lines: [{ name: `Tea ${suffix}`, quantity: 1, unitPrice: 25_000 }],
  });

  return api.automations.create({
    name: `Payment try-it ${suffix}`,
    definition: {
      trigger: {
        kind: 'event',
        event: 'core.payment.paid',
        conditions: {
          match: 'all',
          rules: [
            { path: 'event.payload.referenceId', op: 'eq', value: ref },
            { path: 'event.payload.amount', op: 'gte', value: 25_000 },
          ],
        },
      },
      steps: [
        {
          id: 'mail',
          type: 'action',
          action: 'core.email.send',
          input: {
            to: 'buyer@mail.mn',
            subject: 'Receipt {{event.payload.referenceId}}',
            body: {
              type: 'doc',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'Reference: ' },
                    { type: 'variable', attrs: { id: 'event.payload.referenceId' } },
                  ],
                },
              ],
            },
          },
        },
      ],
    },
  });
};

const openTryIt = async (page: Page, id: string) => {
  await page.goto(`/automations/${id}`);
  await page.getByRole('button', { name: 'Try it' }).click();
};

test('Try it reads a real payment at a glance, edits it in a form and previews the email', async ({
  page,
  api,
}) => {
  const suffix = unique();
  const ref = `ref-${suffix}`;
  const automation = await seedPaymentAutomation(api, suffix, ref);

  await expect
    .poll(async () =>
      (await api.automations.testEvents({ id: automation.id })).data.some(
        (event) => event.payload.referenceId === ref,
      ),
    )
    .toBe(true);

  await page.goto(`/automations/${automation.id}`);
  await expect(page.getByRole('button', { name: 'Try it' })).toBeVisible();

  // Switch to Runs tab first, then click Try it — must switch back to Build and open Test panel.
  await page.getByRole('tab', { name: /^Runs/ }).click();
  await page.getByRole('button', { name: 'Try it' }).click();
  await expect(page.getByRole('tab', { name: 'Build' })).toHaveAttribute('aria-selected', 'true');

  // The event is named by what was bought and paid, so light/dark projects never race.
  await page.getByRole('combobox', { name: 'Try it with' }).click();
  await page.getByRole('option', { name: new RegExp(`^Tea ${suffix} · 250.00 MNT`) }).click();

  const data = page.getByRole('region', { name: 'Test data' });

  await expect(data).toContainText(
    `Tea ${suffix}Quantity: 1 · Unit price: 250.00 MNT · Amount: 250.00 MNT`,
  );
  await expect(data).toContainText(ref);
  await expect(data.getByRole('textbox')).toHaveCount(0);
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Run the test' }).click();
  await expect(page.getByText('The trigger’s conditions hold')).toBeVisible();
  await expect(page.getByText(`Receipt ${ref}`)).toBeVisible();
  await expect(page.getByRole('document', { name: 'Email preview' })).toBeVisible();
  await page.getByRole('button', { name: 'All values' }).click();
  await expect(page.getByText(`Reference: ${ref}`)).toBeVisible();

  // Amounts are typed in tugriks: 249 is under the 250 the trigger asks for.
  await data.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(data.getByLabel('Unit price (MNT)')).toHaveValue('250');
  await data.getByLabel('Amount (MNT)').first().fill('249');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Run the test' }).click();
  await expect(page.getByText('The trigger’s conditions don’t hold')).toBeVisible();

  // Rows come and go, and the JSON is the same data for those who want it.
  const lines = data.getByRole('group', { name: 'Lines' });

  await lines.getByRole('button', { name: 'Add', exact: true }).click();
  await lines.getByLabel('Product').nth(1).fill('Honey');
  await data.getByRole('button', { name: 'Edit as JSON' }).click();

  const json = data.getByRole('textbox', { name: 'Test data (JSON)' });

  await expect(json).toHaveValue(/"amount": 24900,/);
  await expect(json).toHaveValue(/"name": "Honey"/);
  await json.fill('{');
  await expect(page.getByRole('button', { name: 'Run the test' })).toBeDisabled();
  await expect(data.getByRole('button', { name: 'Back to the form' })).toBeDisabled();

  await data.getByRole('button', { name: 'Reset' }).click();
  await data.getByRole('button', { name: 'Back to the form' }).click();
  await expect(data.getByLabel('Amount (MNT)').first()).toHaveValue('250');
  await expect(data.getByLabel('Product')).toHaveCount(1);
});

test('Try it builds a webhook request field by field', async ({ page, api }) => {
  const automation = await api.automations.create({
    name: `Webhook try-it ${unique()}`,
    definition: {
      trigger: {
        kind: 'webhook',
        conditions: {
          match: 'all',
          rules: [{ path: 'event.payload.body.plan', op: 'eq', value: 'pro' }],
        },
      },
      steps: [
        {
          id: 'mail',
          type: 'action',
          action: 'core.email.send',
          input: { to: '{{event.payload.body.email}}', subject: 'Hi', body: 'Hello' },
        },
      ],
    },
  });

  await openTryIt(page, automation.id);

  const data = page.getByRole('region', { name: 'Test data' });

  await expect(data).toContainText('No call received yet');
  await expect(data).toContainText('pro');
  await data.getByRole('button', { name: 'Edit', exact: true }).click();
  await data.getByLabel('New value’s name').fill('email');
  await data.getByRole('button', { name: 'Add', exact: true }).click();
  await data.getByLabel('Email').fill('buyer@mail.mn');
  await expectAccessible(page);
  await data.getByRole('button', { name: 'Done' }).click();
  await expect(data).toContainText('buyer@mail.mn');

  await page.getByRole('button', { name: 'Run the test' }).click();
  await expect(page.getByText('The trigger’s conditions hold')).toBeVisible();
  await expect(page.getByRole('list').getByText('buyer@mail.mn')).toBeVisible();
});

test('Try it starts from an example before the event ever happened', async ({ page, api }) => {
  const automation = await api.automations.create({
    name: `Merge try-it ${unique()}`,
    definition: {
      trigger: { kind: 'event', event: 'core.integration.changed' },
      steps: [
        {
          id: 'mail',
          type: 'action',
          action: 'core.email.send',
          input: { to: 'ops@mail.mn', subject: '{{event.payload.change}}', body: 'Look' },
        },
      ],
    },
  });

  await page.route('**/test-events*', (route) => route.fulfill({ json: { data: [] } }));
  await openTryIt(page, automation.id);

  const data = page.getByRole('region', { name: 'Test data' });

  await expect(data).toContainText('Example data');
  await data.getByRole('button', { name: 'Edit', exact: true }).click();
  await data.getByLabel('Change').fill('Signed out');
  await data.getByRole('button', { name: 'More fields (2)' }).click();
  await expect(data.getByLabel('Connection')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Run the test' }).click();
  await expect(page.getByRole('list').getByText('Signed out')).toBeVisible();
});

test('Try it asks for no data when the trigger carries none', async ({ page, api }) => {
  const automation = await api.automations.create({
    name: `Scheduled try-it ${unique()}`,
    definition: {
      trigger: { kind: 'schedule', every: 'day', at: '09:00' },
      steps: [{ id: 'wait', type: 'delay', amount: 1, unit: 'hours' }],
    },
  });

  await openTryIt(page, automation.id);
  await expect(page.getByRole('button', { name: 'Run the test' })).toBeEnabled();
  await expect(page.getByRole('region', { name: 'Test data' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Run the test' }).click();
  await expect(page.getByText('The trigger’s conditions hold')).toBeVisible();
});
