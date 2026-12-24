import { coreClient, expect, expectAccessible, test, unique } from './fixtures';

/** More messages than the 50 a conversation opens with. */
const LATER = 52;

test('search finds a message far back in any chat, and a tick tells when it was read', async ({
  page,
  api,
  playwright,
  baseURL,
}) => {
  const tag = unique();
  const name = `Site C ${tag}`;
  const reader = `Nomin ${tag}`;
  const account = { email: `member-${tag}@e2e.test`, password: `Ss-${unique()}${unique()}-1` };
  const { id: userId } = await api.users.invite({ ...account, fullName: reader, role: 'member' });
  const { id: channelId } = await api.chat.createGroup({ name, userIds: [userId] });
  const send = (body: string) => api.chatMessages.send({ channelId, body });

  await send(`The crane key is ${tag}`);
  await Promise.all(Array.from({ length: LATER }, (_, index) => send(`Load ${index}`)));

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

  const request = await playwright.request.newContext({
    baseURL,
    storageState: { cookies: [], origins: [] },
  });

  const member = coreClient(request, baseURL);

  await member.auth.signIn(account);
  await member.chat.markRead({ id: channelId });
  await request.dispose();
  // The open chat asks again every 15 seconds; opened anew, at once.
  await page.reload();
  await expect(sent.getByText(`Read by ${reader}`)).toBeAttached();
  await expectAccessible(page);
});
