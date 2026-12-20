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
    access: { areas: { contacts: 'read', files: 'read' } },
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

test("the panel beside an AI employee's chat shows its files and each sub-agent's session", async ({
  page,
  api,
}) => {
  const name = `Nara ${unique()}`;
  const { id } = await hire(api, name);
  const main = page.getByRole('main');
  const tabs = main.getByRole('list', { name: 'Open in the side panel' });
  const tree = main.getByRole('navigation', { name: 'Files' });

  await page.goto(`/ai-team/${id}`);
  await expect(main.getByRole('tab', { name: 'Files' })).toHaveCount(0);
  await main.getByRole('button', { name: 'Side panel', exact: true }).click();
  await expect(main.getByText('No files yet')).toBeVisible();
  await expectAccessible(page);

  await main
    .getByTestId('canvas')
    .locator('input[type="file"]')
    .setInputFiles({
      name: 'playbook.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# Call the new leads first'),
    });
  await expect(main.getByRole('heading', { name: 'Call the new leads first' })).toBeVisible();
  await expect(tabs.getByRole('button', { name: 'playbook.md', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await ask(main, `Have a subagent look up customers and try to add ${name}`);
  await expect(main.getByText(/The subagent says: The write was refused/)).toBeVisible();

  await main.getByRole('button', { name: /^Worked for / }).click();
  await main.getByRole('link', { name: 'Open session' }).click();

  const session = page.getByTestId('subagent-session');

  await expect(session.getByRole('heading', { name: 'Look up customers' })).toBeVisible();
  await expect(session.getByText('Done', { exact: true })).toBeVisible();
  await expect(session.getByText(/Saved research\/customers\.json/)).toBeVisible();
  await expect(session.getByRole('textbox')).toBeHidden();
  await expect(main.getByRole('textbox', { name: 'Message' })).toBeVisible();
  await expectAccessible(page);

  await tabs.getByRole('button', { name: 'Files', exact: true }).click();
  await expect(tree.getByRole('button', { name: /playbook\.md/ })).toBeVisible();
  await tree.getByRole('button', { name: /customers\.json/ }).click();
  await expect(main.getByText('Sub-agent: Look up customers')).toBeVisible();
  await expectAccessible(page);

  await main.getByRole('button', { name: 'Add a panel' }).click();
  await page.getByRole('menuitem', { name: 'Sub-agents' }).click();
  await main
    .getByRole('list', { name: 'Sub-agents' })
    .getByRole('button', { name: /^Look up customers/ })
    .click();
  await expect(session).toBeVisible();
  await expect(page).toHaveURL(/&sub=\d+$/);
  await expectAccessible(page);

  // A narrow screen has no room beside the chat: the session takes its place.
  await page.setViewportSize({ width: 900, height: 800 });
  await session.getByRole('link', { name: `Back to ${name}` }).click();
  await expect(session).toBeHidden();
  await expect(main.getByRole('textbox', { name: 'Message' })).toBeVisible();

  await main.getByRole('button', { name: 'Side panel', exact: true }).click();

  const sheet = page.getByRole('dialog', { name: 'Side panel' });

  await expect(sheet.getByRole('list', { name: 'Open in the side panel' })).toBeVisible();
  await expectAccessible(page);
  await sheet.getByRole('button', { name: 'Close side panel' }).click();
  await expect(sheet).toBeHidden();
});

test('two people write in one chat with an AI employee, and it says who wrote what', async ({
  page,
  browser,
  api,
  baseURL,
}) => {
  const name = `Tuya ${unique()}`;
  const { id } = await hire(api, name);
  const main = page.getByRole('main');

  await page.goto(`/ai-team/${id}`);
  await ask(main, 'Hello there');
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
  await expect(page).toHaveURL(/\?thread=/);

  const teammate = await signInAsNewMember(browser, api);
  const theirs = teammate.getByRole('main');

  await expect(teammate.getByRole('heading', { name: 'Choose your language' })).toBeVisible();
  await coreClient(teammate.request, baseURL).auth.onboarded();
  await teammate.goto(`/ai-team/${id}`);
  await theirs.getByRole('button', { name: 'Chats', exact: true }).click();
  await teammate.getByRole('dialog').locator('a[href*="thread="]').click();
  await expect(theirs.getByText('Hello there')).toBeVisible();
  await expect(theirs.getByText('You', { exact: true })).toBeHidden();

  // What a teammate writes shows on the owner's screen without a reload.
  await ask(theirs, 'And hello from me');
  await expect(theirs.getByText('You', { exact: true })).toBeVisible();
  await expect(main.getByText('And hello from me')).toBeVisible();
  await expect(main.getByText('Mia Member', { exact: true })).toBeVisible();
  await expect(main.getByText('Hello! How can I help?')).toHaveCount(2);
  await expectAccessible(page);

  await main.getByRole('button', { name: 'Who chatted: 2 people' }).click();

  const people = page.getByRole('dialog', { name: 'Who chatted' });

  await expect(people.getByText('AI employee')).toBeVisible();
  await expect(people.getByRole('listitem').filter({ hasText: 'Mia Member' })).toContainText(
    '1 message',
  );
  await expectAccessible(page);

  // Who did not start the chat, and manages no AI employee, cannot delete it.
  await theirs.getByRole('button', { name: 'Chats', exact: true }).click();
  await teammate.getByRole('dialog').locator('a[href*="thread="]').click({ button: 'right' });
  await expect(teammate.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
  await expect(teammate.getByRole('menuitem', { name: 'Delete' })).toBeHidden();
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
  await expect(main.getByRole('tab', { name: 'About', exact: true })).toBeVisible();
  await expect(main.getByRole('tab', { name: 'Settings', exact: true })).toBeHidden();

  await main.getByRole('textbox', { name: 'Message' }).fill('Hello there');
  await main.getByRole('textbox', { name: 'Message' }).press('Enter');
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
  await expectAccessible(page);
});
