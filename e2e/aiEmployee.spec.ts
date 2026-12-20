import { ask, connectFakeModel } from './assistantPanel';
import { coreClient, expect, expectAccessible, test, unique } from './fixtures';
import { signInAsNewMember } from './newMember';

test.beforeEach(connectFakeModel);

const hire = (api: ReturnType<typeof coreClient>, name: string) =>
  api.agents.create({
    name,
    instructions: 'Check new leads each morning and flag the ones to call first.',
    inTeam: true,
    avatarBody: 'squircle',
    avatarColor: 'blue',
    avatarExpression: 'attentive',
    access: { areas: { contacts: 'read' } },
  });

test('a manager restyles an AI employee and chats with it on its page', async ({ page, api }) => {
  const name = `Sara ${unique()}`;
  const { id } = await hire(api, name);
  const main = page.getByRole('main');

  await page.goto(`/ai-team/${id}`);
  await expect(main.getByRole('heading', { name })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Attach files' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Select part of the page' })).toBeHidden();
  await expectAccessible(page);

  // Its face is in the header and in the greeting; both open the picker.
  await main.getByRole('button', { name: 'Change its look' }).first().click();
  await page.getByRole('button', { name: 'Violet' }).click();
  await expect.poll(async () => (await api.agents.get({ id })).avatarColor).toBe('violet');
  await expectAccessible(page);
  await page.keyboard.press('Escape');

  await main.getByRole('button', { name: 'Run your job now' }).click();
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/ai-team/${id}\\?thread=`));
  await expectAccessible(page);

  const thread = new URL(page.url()).searchParams.get('thread') ?? '';

  await page.reload();
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();

  await main.getByRole('button', { name: 'Chats', exact: true }).click();

  const chats = page.getByRole('dialog', { name: `Chats with ${name}` });

  await expect(chats.locator(`a[href$="thread=${thread}"]`)).toBeVisible();
  await expectAccessible(page);

  // The assistant's own list leaves the employee's chats out.
  await page.goto('/assistant');
  await ask(main, 'Hello there');
  await expect(page).toHaveURL(/[?&]thread=/);

  const own = new URL(page.url()).searchParams.get('thread') ?? '';
  const rail = main.getByRole('navigation', { name: 'Conversations' });

  await expect(rail.locator(`a[href$="thread=${own}"]`)).toBeVisible();
  await expect(rail.locator(`a[href$="thread=${thread}"]`)).toBeHidden();
});

test('a member who manages no AI employee chats with one but cannot change it', async ({
  browser,
  api,
  baseURL,
}) => {
  const name = `Bat ${unique()}`;
  const { id } = await hire(api, name);
  const page = await signInAsNewMember(browser, api);
  const main = page.getByRole('main');

  await expect(page.getByRole('heading', { name: 'Choose your language' })).toBeVisible();

  const member = coreClient(page.request, baseURL);

  await member.auth.onboarded();
  await expect(member.agents.update({ id, avatarColor: 'violet' })).rejects.toThrow();

  await page.goto(`/ai-team/${id}`);
  await expect(main.getByRole('heading', { name })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Change its look' })).toBeHidden();
  await expect(main.getByRole('button', { name: 'Settings', exact: true })).toBeHidden();

  await main.getByRole('textbox', { name: 'Message' }).fill('Hello there');
  await main.getByRole('textbox', { name: 'Message' }).press('Enter');
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
  await expectAccessible(page);
});
