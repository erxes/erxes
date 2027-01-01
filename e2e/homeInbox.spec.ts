import { connectFakeModel } from './assistantPanel';
import { hire } from './employee';
import { expect, expectAccessible, test, unique } from './fixtures';

test.beforeEach(connectFakeModel);

test('a member gives an AI employee work on a customer, then answers and accepts it on Home', async ({
  page,
  api,
}) => {
  const name = `Sara${unique()}`;
  const customer = `Bat${unique()}`;

  await hire(api, name);
  const { id } = await api.customers.create({ firstName: customer });
  const main = page.getByRole('main');

  await page.goto(`/contacts/customers/${id}`);
  await main.getByRole('button', { name: /^AI employee: / }).click();
  await page.getByRole('menuitemradio', { name }).click();

  const words = main.getByRole('textbox', { name: `Ask ${name} to do something here` });

  await words.fill('Plan a call');
  await expectAccessible(page);
  await words.press('Enter');
  await expect(main.getByText('Call them this week?')).toBeVisible();

  await page.goto('/');

  const waiting = main
    .getByRole('region', { name: 'Needs you' })
    .getByRole('listitem')
    .filter({ hasText: customer });

  await expect(waiting.getByText('Call them this week?')).toBeVisible();
  await expectAccessible(page);
  await waiting.getByRole('button', { name: 'Yes, this week' }).click();

  const finished = main
    .getByRole('region', { name: 'Finished' })
    .getByRole('listitem')
    .filter({ hasText: customer });

  await expect(finished.getByText('The call is planned: Yes, this week.')).toBeVisible();
  await expect(waiting).toBeHidden();
  await expectAccessible(page);
  await finished.getByRole('button', { name: 'Accept' }).click();
  await expect(finished).toBeHidden();
});
