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
