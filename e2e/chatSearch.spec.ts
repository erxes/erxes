import { coreClient, expect, expectAccessible, test, unique } from './fixtures';
import { signInAsNewMember } from './newMember';

test('search finds a message far back in any chat, and a tick tells when it was read', async ({
  page,
  api,
  browser,
  baseURL,
}) => {
  const tag = unique();
  const name = `Site C ${tag}`;
  const mia = await signInAsNewMember(browser, api);

  await expect(mia.getByRole('heading', { name: 'Choose your language' })).toBeVisible();
  const miaApi = coreClient(mia.request, baseURL);
  const { user } = await miaApi.auth.me();
  const { id: channelId } = await api.chat.createGroup({ name, userIds: [user.id] });
  const send = (body: string) => api.chatMessages.send({ channelId, body });

  await send(`The crane key is ${tag}`);

  // More than the page a conversation opens with.
  for (const batch of [0, 1, 2, 3, 4, 5])
    await Promise.all(Array.from({ length: 10 }, (_, index) => send(`Load ${batch}${index}`)));

  const last = await send('Done for today');

  await page.goto('/');
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  const dock = page.getByRole('complementary', { name: 'Chat', exact: true });

  await dock.getByRole('button', { name: 'Search chats and messages' }).click();
  const search = page.getByRole('dialog', { name: 'Search chats and messages' });

  await search.getByRole('combobox').fill(name);
  await expect(search.getByRole('group', { name: 'Chats' }).getByText(name)).toBeVisible();
  await search.getByRole('combobox').fill(`key is ${tag}`);
  const found = search.getByRole('option').filter({ hasText: `The crane key is ${tag}` });

  await expect(found).toContainText(name);
  await expectAccessible(page);
  await found.click();
  await expect(search).toBeHidden();
  await expect(dock.getByText(`The crane key is ${tag}`)).toBeInViewport();

  const sent = dock.locator(`#message-${last.id}`);

  await expect(sent.getByText('Sent', { exact: true })).toBeAttached();
  await miaApi.chat.markRead({ id: channelId });
  await expect(sent.getByText('Read by Mia Member')).toBeAttached({ timeout: 20_000 });
  await expectAccessible(page);
  await mia.context().close();
});
