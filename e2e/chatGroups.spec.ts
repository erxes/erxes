import { expect, expectAccessible, test, unique } from './fixtures';

// A made-up microphone, so a voice message records without asking.
test.use({
  permissions: ['microphone'],
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});

type Api = Parameters<Parameters<typeof test>[2]>[0]['api'];

const invite = async (api: Api, fullName: string) => {
  const { id } = await api.users.invite({
    email: `member-${unique()}@e2e.test`,
    password: `Gg-${unique()}${unique()}-1`,
    fullName,
    role: 'member',
  });

  return id;
};

test('a member starts a group chat, answers a message in it and sends their voice', async ({
  page,
  api,
}) => {
  const tag = unique();
  const people = [`Nomin ${tag}`, `Temuulen ${tag}`];
  const name = `Site B ${tag}`;

  await Promise.all(people.map((person) => invite(api, person)));
  await page.goto('/');
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  const dock = page.getByRole('complementary', { name: 'Chat', exact: true });

  await dock.getByRole('button', { name: 'New message' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New message' });

  for (const person of people) {
    await dialog.getByPlaceholder('Find teammates and AI employees').fill(person);
    await dialog.getByRole('option', { name: person }).click();
  }

  await dialog.getByRole('textbox', { name: 'Group name' }).fill(name);
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Start group' }).click();

  const composer = dock.getByRole('textbox', { name: `Message ${name}` });

  await composer.fill('Who brings the drill?');
  await composer.press('Enter');

  const asked = dock.locator('[id^="message-"]').filter({ hasText: 'Who brings the drill?' });

  await asked.hover();
  await asked.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(dock.getByRole('button', { name: 'Stop replying' })).toBeVisible();
  await composer.fill('I do');
  await composer.press('Enter');

  const answer = dock.locator('[id^="message-"]').filter({ hasText: 'I do' });

  await expect(answer.getByRole('button', { name: /Who brings the drill/ })).toBeVisible();
  await expect(dock.getByRole('button', { name: 'Stop replying' })).toBeHidden();

  await dock.getByRole('button', { name: 'Record a voice message' }).click();
  await expect(dock.getByRole('timer')).toHaveText('0:02');
  await expectAccessible(page);
  await dock.getByRole('button', { name: 'Send the voice message' }).click();

  const play = dock.getByRole('button', { name: 'Play voice message' });

  await expect(play).toBeVisible();
  await play.click();
  await expect(dock.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expectAccessible(page);

  await dock.getByRole('button', { name: 'Details' }).click();
  await expect(dock.getByRole('heading', { name })).toBeVisible();
  await expectAccessible(page);
  await dock.getByRole('tab', { name: 'Files' }).click();
  await dock.getByRole('button', { name: /^Voice/ }).click();
  await expect(play).toBeVisible();
  await expectAccessible(page);
});

test('a member pins, mutes and hides a chat, and finds a message in it', async ({ page, api }) => {
  const name = `Friday lunch ${unique()}`;

  const { id } = await api.chat.createGroup({
    name,
    userIds: [await invite(api, `Saraa ${unique()}`)],
  });

  await api.chatMessages.send({ channelId: id, body: 'Khuushuur or buuz?' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Chat', exact: true }).click();
  const dock = page.getByRole('complementary', { name: 'Chat', exact: true });
  const row = dock.getByRole('listitem').filter({ hasText: name });

  const choose = async (item: string) => {
    await row.hover();
    await row.getByRole('button', { name: 'Conversation menu' }).click();
    await page.getByRole('menuitem', { name: item }).click();
  };

  await choose('Pin chat');

  const pinned = dock
    .locator('[data-sidebar="group"]')
    .filter({ has: page.getByText('Pinned', { exact: true }) });

  await expect(pinned.getByRole('button', { name })).toBeVisible();

  await choose('Mute');
  await page.getByRole('menuitem', { name: 'For 30 days' }).click();
  await expect(row.getByLabel('Muted')).toBeVisible();
  await expectAccessible(page);

  await row.getByRole('button', { name }).first().click();
  await dock.getByRole('button', { name: 'Details' }).click();
  await dock.getByRole('button', { name: 'Search', exact: true }).click();
  await dock.getByRole('searchbox', { name: 'Search in this chat' }).fill('buuz');
  await expect(
    dock.getByRole('complementary', { name: 'Details' }).getByText('Khuushuur or buuz?'),
  ).toBeVisible();
  await expectAccessible(page);

  await dock.getByRole('button', { name: 'Back to the conversation' }).click();
  await dock.getByRole('button', { name: 'Hide chat' }).click();
  await expect(row).toBeHidden();
  await dock.getByRole('button', { name: 'Hidden chats' }).click();

  const hidden = page.getByRole('dialog', { name: 'Hidden chats' });

  await expectAccessible(page);
  await hidden.getByRole('listitem').filter({ hasText: name }).getByText('Show').click();
  await page.keyboard.press('Escape');
  await expect(row).toBeVisible();
});
