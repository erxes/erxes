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
    lines: [{ name: 'Tea', quantity: 1, unitPrice: 25_000 }],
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

test('Try it works from the Runs tab and previews rich emails for event triggers', async ({
  page,
  api,
}) => {
  const suffix = unique();
  const ref = `ref-${suffix}`;
  const automation = await seedPaymentAutomation(api, suffix, ref);

  let paymentEventId = '';

  await expect
    .poll(async () => {
      const found = (await api.automations.testEvents({ id: automation.id })).data.find(
        (event) => event.payload.referenceId === ref,
      );

      paymentEventId = found?.id ?? '';

      return Boolean(found);
    })
    .toBe(true);

  await page.goto(`/automations/${automation.id}`);
  await expect(page.getByRole('button', { name: 'Try it' })).toBeVisible();

  // Switch to Runs tab first, then click Try it — must switch back to Build and open Test panel.
  await page.getByRole('tab', { name: /^Runs/ }).click();
  await page.getByRole('button', { name: 'Try it' }).click();

  await expect(page.getByRole('tab', { name: 'Build' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Event payload (JSON)')).toBeVisible();

  // Explicitly select this test's payment event so concurrent light/dark projects never race.
  await page.getByRole('combobox', { name: 'Recent event' }).click();
  await page.getByRole('option', { name: new RegExp(paymentEventId.slice(0, 8)) }).click();
  await expect(page.getByLabel('Event payload (JSON)')).toContainText(ref);

  await page.getByRole('button', { name: 'Run the test' }).click();

  await expect(page.getByText('The trigger’s conditions hold')).toBeVisible();
  await expect(page.getByText(`Receipt ${ref}`)).toBeVisible();
  await expect(page.getByRole('document', { name: 'Email preview' })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Raw input' }).click();
  await expect(page.getByText(`Reference: ${ref}`)).toBeVisible();
});
