import { ask, connectFakeModel, openAssistant } from './assistantPanel';
import { hire } from './employee';
import { coreClient, expect, expectAccessible, test, unique } from './fixtures';
import { signInAsNewOwner } from './newMember';

test.beforeEach(connectFakeModel);

test('a member approves what nobody can take back, and may always allow it', async ({
  browser,
  api,
  baseURL,
}) => {
  // What they always allow goes for all of their chats, those of the same test in the other theme
  // too: each has a member of its own.
  const page = await signInAsNewOwner(browser, api);

  await expect(page.getByRole('heading', { name: 'Choose your language' })).toBeVisible();
  await coreClient(page.request, baseURL).auth.onboarded();

  const first = `Old${unique()}`;
  const second = `Stale${unique()}`;

  for (const name of [first, second]) await api.tags.create({ type: 'customer', name });

  const tagged = async (name: string) =>
    (await api.tags.list({ type: 'customer', search: name })).data.length;

  await page.goto('/contacts/customers');
  const panel = await openAssistant(page);

  await ask(panel, `Delete the customer tag ${first}`);

  const card = panel.getByRole('region', { name: `Delete the tag ${first}` });

  await expect(card.getByText('You can’t undo this')).toBeVisible();
  await expect(card.getByText(first, { exact: true })).toBeVisible();
  await expectAccessible(page);
  expect(await tagged(first)).toBe(1);

  await card.getByRole('button', { name: 'Decline' }).click();
  await expect(panel.getByText(`Declined: Delete the tag ${first}`)).toHaveCount(2);
  await expect(panel.getByText('Thanks, noted.')).toBeVisible();
  expect(await tagged(first)).toBe(1);

  await ask(panel, `Delete the customer tag ${first}`);
  await card.getByRole('button', { name: 'Always allow' }).click();
  await expect(panel.getByText(`Approved: Delete the tag ${first}`)).toHaveCount(2);
  await expect.poll(() => tagged(first)).toBe(0);

  await ask(panel, `Delete the customer tag ${second}`);
  await expect.poll(() => tagged(second)).toBe(0);
});

test('a member undoes what an AI employee changed', async ({ page, api }) => {
  const name = `Sara${unique()}`;
  const customer = `Bat${unique()}`;
  const { id } = await hire(api, name);
  const main = page.getByRole('main');

  const found = async () => (await api.customers.list({ search: customer })).data.length;

  await page.goto(`/ai-team/${id}`);
  await ask(main, `Add a customer named ${customer}`);

  await expect(main.getByText('Changed: Create a customer')).toBeVisible();
  await expect(main.getByText('Do this every weekday at 9:00?')).toBeVisible();
  await expectAccessible(page);
  expect(await found()).toBe(1);

  await main.getByRole('button', { name: 'Undo' }).click();
  await expect(main.getByText('Undone')).toBeVisible();
  expect(await found()).toBe(0);

  await page.reload();
  await expect(main.getByText('Undone')).toBeVisible();
});
