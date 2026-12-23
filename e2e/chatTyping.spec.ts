import { connectFakeModel } from './assistantPanel';
import { hire } from './employee';
import { coreClient, expect, expectAccessible, test, unique } from './fixtures';
import { signInAsNewMember } from './newMember';

test.beforeEach(connectFakeModel);

test('a teammate shows as typing in the conversation, its thread and the list, until they send', async ({
  page,
  api,
  browser,
  baseURL,
}) => {
  const name = `typing-${unique()}`;
  const channel = await api.chat.create({ name });
  const root = await api.chatMessages.send({ channelId: channel.id, body: 'Who is in on Friday?' });
  const mia = await signInAsNewMember(browser, api);

  await expect(mia.getByRole('heading', { name: 'Choose your language' })).toBeVisible();
  await coreClient(mia.request, baseURL).auth.onboarded();
  await mia.goto(`/channels/${channel.id}`);
  await mia.getByRole('button', { name: 'Join channel' }).click();
  await page.goto(`/channels/${channel.id}`);

  const messages = page.getByRole('main').getByRole('log', { name: 'Messages' });
  const typing = messages.getByText('Mia Member is typing…');
  const row = page.getByRole('listitem').filter({ has: page.getByRole('link', { name }) });
  const composer = mia.getByRole('textbox', { name: `Message #${name}` });

  await expect(messages.getByText('Who is in on Friday?')).toBeVisible();
  await composer.pressSequentially('Me');
  await expect(typing).toBeVisible();
  await expect(row.locator('.typing-dot')).toHaveCount(3);
  await expectAccessible(page);

  await composer.press('Enter');
  await expect(messages.getByText('Me', { exact: true })).toBeVisible();
  await expect(typing).toBeHidden();
  await expect(row.locator('.typing-dot')).toHaveCount(0);

  // A reply being written shows in the thread, not in the conversation.
  await mia.goto(`/channels/${channel.id}?thread=${root.id}`);
  await page.goto(`/channels/${channel.id}?thread=${root.id}`);
  const thread = page.getByRole('complementary', { name: 'Thread' });

  await expect(thread.getByText('Who is in on Friday?')).toBeVisible();
  await mia.getByRole('textbox', { name: 'Reply…' }).pressSequentially('And Bat');
  await expect(thread.getByText('Mia Member is typing…')).toBeVisible();
  await expect(typing).toBeHidden();
  await mia.context().close();
});

test('an AI employee shows as typing until its answer takes the place', async ({ page, api }) => {
  const name = `Tuya ${unique()}`;
  const { id } = await hire(api, name);
  const main = page.getByRole('main');

  await page.goto(`/ai-team/${id}`);
  const composer = main.getByRole('textbox', { name: `Message ${name}` });

  await composer.fill('Plan the launch week');
  await composer.press('Enter');
  const typing = main.getByText(`${name} is typing…`);

  await expect(typing).toBeVisible();
  await expectAccessible(page);
  // Longer than one signal lasts, so it is told of again while it works.
  await expect(main.getByText('Launch week is planned.')).toBeVisible({ timeout: 20_000 });
  await expect(typing).toBeHidden();
});
