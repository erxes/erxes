import { expect, expectAccessible, test, unique } from './fixtures';

test('Try it works from the Runs tab and previews rich emails for event triggers', async ({
  page,
  api,
}) => {
  const suffix = unique();
  const ref = `ref-${suffix}`;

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

  const automation = await api.automations.create({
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
  await expect(page.getByLabel('Event payload (JSON)')).toBeVisible();
  await expect(page.getByLabel('Event payload (JSON)')).toContainText(ref);

  await page.getByRole('button', { name: 'Run the test' }).click();

  await expect(page.getByText('The trigger’s conditions hold')).toBeVisible();
  await expect(page.getByText(`Receipt ${ref}`)).toBeVisible();
  await expect(page.getByRole('document', { name: 'Email preview' })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Raw input' }).click();
  await expect(page.getByText(`Reference: ${ref}`)).toBeVisible();
});
