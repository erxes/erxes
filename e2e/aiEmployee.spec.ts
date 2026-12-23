import { ask, connectFakeModel } from './assistantPanel';
import { hire, pastSession } from './employee';
import { coreClient, expect, expectAccessible, test, unique } from './fixtures';
import { signInAsNewMember } from './newMember';

test.beforeEach(connectFakeModel);

test('a manager restyles a teammate, adds them to a channel and gets an inline reply', async ({
  page,
  api,
}) => {
  const name = `Sara${unique()}`;
  const { id } = await hire(api, name);
  const main = page.getByRole('main');

  await page.goto(`/ai-team/${id}`);
  await expect(main.getByRole('heading', { name })).toBeVisible();
  await expect(main.getByRole('tab', { name: 'Chat', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(main.getByRole('button', { name: 'Attach files' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Select part of the page' })).toBeVisible();
  await expectAccessible(page);

  await main.getByRole('button', { name: 'Change its look' }).click();
  await page.getByRole('button', { name: 'Violet' }).click();
  await expect.poll(async () => (await api.agents.get({ id })).avatarColor).toBe('violet');
  await expectAccessible(page);
  await page.keyboard.press('Escape');

  await expect(main.getByRole('textbox', { name: `Message ${name}` })).toBeVisible();
  const channel = await api.chat.create({ name: `ops-${unique()}` });
  await page.goto(`/channels/${channel.id}`);
  await main.getByRole('button', { name: /1 member/ }).click();
  await page.getByRole('button', { name: 'Add people' }).click();
  await page.getByRole('option', { name: new RegExp(name) }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(main.getByRole('button', { name: '2 members' })).toBeVisible();
  await main.getByRole('button', { name: 'Close', exact: true }).click();

  const composer = main.getByRole('textbox', { name: `Message #${channel.name}` });
  await composer.fill(`@${name}`);
  await page.getByRole('option', { name: new RegExp(name) }).click();
  await page.keyboard.insertText('Hello there');
  await composer.press('Enter');
  const reply = main.getByText('Hello! How can I help?');
  await expect(reply).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Thread' })).toBeHidden();
  await expect(page).toHaveURL(`/channels/${channel.id}`);
  await expectAccessible(page);
  await page.reload();
  await expect(reply).toBeVisible();
});

test('the same team role controls the employee profile and posting in a restricted channel', async ({
  page,
  api,
}) => {
  const name = `Editor${unique()}`;
  const { id, userId } = await hire(api, name);

  const publisher = await api.roles.create({
    name: `Publisher ${unique()}`,
    permissions: ['chat.manage'],
  });

  const main = page.getByRole('main');
  await page.goto(`/ai-team/${id}`);
  await main.getByRole('tab', { name: 'Settings', exact: true }).click();
  await main.getByText('Member', { exact: true }).click();
  const option = page.getByRole('option', { name: publisher.name, exact: true });
  await expect(option).toBeVisible();
  await expect(page.getByRole('option', { name: 'Owner', exact: true })).toHaveCount(0);
  await option.click();
  await expect.poll(async () => (await api.users.get({ id: userId })).role).toBe(publisher.key);

  await page.goto('/settings/team-members');
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row.getByText(publisher.name, { exact: true })).toBeVisible();

  const channel = await api.chat.create({
    name: `news-${unique()}`,
    posting: 'admins',
    allowedRoles: [publisher.key],
    memberIds: [userId],
  });

  await page.goto(`/channels/${channel.id}`);
  const composer = main.getByRole('textbox', { name: `Message #${channel.name}` });
  await composer.fill(`@${name}`);
  await page.getByRole('option', { name: new RegExp(name) }).click();
  await page.keyboard.insertText('Hello there');
  await composer.press('Enter');
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
  await expect(page).toHaveURL(`/channels/${channel.id}`);
});

test('the assistant keeps employee sessions out of personal history', async ({ page, api }) => {
  const { userId } = await hire(api, `Dana ${unique()}`);
  const { threadId: thread } = await pastSession(api, userId);
  const main = page.getByRole('main');

  // The assistant's own list leaves the employee's chats out.
  await page.goto('/assistant');
  await ask(main, 'Hello there');
  await expect(page).toHaveURL(/[?&]thread=/);

  const own = new URL(page.url()).searchParams.get('thread') ?? '';
  const rail = main.getByRole('navigation', { name: 'Conversations' });

  await expect(rail.locator(`a[href$="thread=${own}"]`)).toBeVisible();
  await expect(rail.locator(`a[href$="thread=${thread}"]`)).toBeHidden();
});

test("an employee's Files tab shares uploads with existing assistant sessions", async ({
  page,
  api,
}) => {
  const name = `Nara ${unique()}`;
  const { id, userId } = await hire(api, name);
  const main = page.getByRole('main');
  const tabs = main.getByRole('list', { name: 'Open in the side panel' });
  const tree = main.getByRole('navigation', { name: 'Files' });

  await page.goto(`/ai-team/${id}`);
  const files = main.getByRole('tab', { name: 'Files', exact: true });
  await files.click();
  await expect(page).toHaveURL(`/ai-team/${id}?tab=files`);
  await expect(files).toHaveAttribute('aria-selected', 'true');
  await expect(main.getByText('No files yet')).toBeVisible();
  await expectAccessible(page);

  await main
    .getByRole('region', { name: `${name}'s files` })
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

  await expect(tree.getByRole('button', { name: /playbook\.md/ })).toBeVisible();
  await expectAccessible(page);
  await page.reload();
  await expect(files).toHaveAttribute('aria-selected', 'true');
  await expect(tree.getByRole('button', { name: /playbook\.md/ })).toBeVisible();

  const { threadId } = await pastSession(api, userId);
  await page.goto(`/ai-team/${id}?thread=${threadId}`);
  await expect(page).toHaveURL(`/assistant?thread=${threadId}`);
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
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

  await main.getByRole('button', { name: 'Add a panel' }).click();
  await page.getByRole('menuitem', { name: 'Files', exact: true }).click();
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

test('on a phone an employee file opens over the file list', async ({ page, api }) => {
  const name = `Nara ${unique()}`;
  const { id } = await hire(api, name);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/ai-team/${id}`);
  await expect(page.getByRole('tab', { name: 'Settings', exact: true })).toBeInViewport({
    ratio: 1,
  });
  await page.getByRole('tab', { name: 'Files', exact: true }).click();
  const region = page.getByRole('region', { name: `${name}'s files` });
  await expect(region.getByText('No files yet')).toBeVisible();
  await region.locator('input[type="file"]').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Follow up tomorrow'),
  });
  const sheet = page.getByRole('dialog', { name: 'Side panel' });
  await expect(sheet.getByText('Follow up tomorrow')).toBeVisible();
  await expectAccessible(page);
  await sheet.getByRole('button', { name: 'Close side panel' }).click();
  await expect(region.getByRole('button', { name: /notes\.txt/ })).toBeVisible();
});

test('two people write in one chat with an AI employee, and it says who wrote what', async ({
  page,
  browser,
  api,
  baseURL,
}) => {
  const name = `Tuya ${unique()}`;
  const { id, userId } = await hire(api, name);
  const main = page.getByRole('main');

  const { threadId } = await pastSession(api, userId);
  await page.goto(`/assistant?thread=${threadId}`);
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
  await expect(page).toHaveURL(/\?thread=/);

  const teammate = await signInAsNewMember(browser, api);
  const theirs = teammate.getByRole('main');

  await expect(teammate.getByRole('heading', { name: 'Choose your language' })).toBeVisible();
  await coreClient(teammate.request, baseURL).auth.onboarded();
  await teammate.goto(`/ai-team/${id}`);
  await theirs.getByRole('link', { name, exact: true }).click();
  await theirs.getByRole('button', { name: 'Shared sessions' }).click();
  await theirs.locator(`a[href$="thread=${threadId}"]`).click();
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
  await teammate.goto(`/ai-team/${id}`);
  await theirs.getByRole('link', { name, exact: true }).click();
  await theirs.getByRole('button', { name: 'Shared sessions' }).click();
  await theirs.locator(`a[href$="thread=${threadId}"]`).click({ button: 'right' });
  await expect(teammate.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
  await expect(teammate.getByRole('menuitem', { name: 'Delete' })).toBeHidden();
});

test('the employee page and Chat share one private DM per member', async ({
  browser,
  api,
  baseURL,
}) => {
  const name = `Bat ${unique()}`;
  const { id, userId } = await hire(api, name);
  const page = await signInAsNewMember(browser, api);
  const main = page.getByRole('main');

  await expect(page.getByRole('heading', { name: 'Choose your language' })).toBeVisible();

  const member = coreClient(page.request, baseURL);

  await member.auth.onboarded();
  await expect(member.agents.update({ id, avatarColor: 'violet' })).rejects.toThrow();

  await page.goto(`/ai-team/${id}`);
  await expect(main.getByRole('heading', { name })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Change its look' })).toBeHidden();
  await expect(
    main.getByText('Check new leads each morning and flag the ones to call first.'),
  ).toBeVisible();
  await expect(main.getByRole('button', { name: 'Shared sessions' })).toBeHidden();
  await expect(main.getByRole('tab', { name: 'Settings', exact: true })).toBeHidden();

  const composer = main.getByRole('textbox', { name: `Message ${name}` });
  const question = `Hello there ${unique()}`;
  await composer.fill(question);
  await composer.press('Enter');
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
  await expectAccessible(page);

  const direct = await member.chat.openDirect({ userIds: [userId] });
  const other = await api.chat.openDirect({ userIds: [userId] });
  expect(other.id).not.toBe(direct.id);
  await expect(api.chatMessages.list({ channelId: direct.id })).rejects.toThrow();
  await expect(member.chatMessages.list({ channelId: other.id })).rejects.toThrow();
  expect((await api.chatMessages.list({ channelId: other.id })).data).toEqual([]);

  await page.goto(`/channels/${direct.id}`);
  await expect(main.getByText(question)).toBeVisible();
  await composer.fill('A follow-up from Chat');
  await composer.press('Enter');
  await expect(main.getByText('A follow-up from Chat')).toBeVisible();

  await page.getByRole('link', { name: new RegExp(name) }).click();
  await expect(page).toHaveURL(`/ai-team/${id}`);
  await expect(main.getByText('A follow-up from Chat')).toBeVisible();
  const message = main.locator('[id^="message-"]').filter({ hasText: question });
  await message.hover();
  await message.getByRole('button', { name: 'Reply in thread' }).click();
  await expect(page).toHaveURL(/\?reply=/);
  await page.reload();
  await expect(
    main.getByRole('complementary', { name: 'Thread' }).getByText(question),
  ).toBeVisible();
  await main.getByRole('tab', { name: 'Files', exact: true }).click();
  await expect(page).toHaveURL(`/ai-team/${id}?tab=files`);
  await main.getByRole('tab', { name: 'Chat', exact: true }).click();
  await expect(main.getByRole('complementary', { name: 'Thread' })).toBeHidden();
  await expect(main.getByText(question)).toBeVisible();
});
