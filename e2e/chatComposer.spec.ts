import type { Locator, Page } from '@playwright/test';
import { hire } from './employee';
import { expect, expectAccessible, test, unique } from './fixtures';

test('typing @ suggests only the people in the conversation, once they are added', async ({
  page,
  api,
}) => {
  const name = `mention-${unique()}`;
  const channel = await api.chat.create({ name });
  const helper = `Helper ${unique()}`;
  const { userId } = await hire(api, helper);

  const dock = page.getByRole('complementary', { name: 'Chat', exact: true });
  const composer = dock.getByRole('textbox', { name: `Message #${name}` });
  const suggested = dock.getByRole('listbox', { name: 'Mention someone' }).getByRole('option');

  const members = page.waitForResponse((answer) =>
    answer.url().includes(`/chat/channels/${channel.id}/members`),
  );

  await page.goto(`/chat/${channel.id}`);
  await members;
  await composer.pressSequentially('@Helper');
  await expect(suggested).toHaveCount(0);

  await api.chat.addMembers({ id: channel.id, userIds: [userId] });
  await expect(suggested).toContainText([helper]);
  await expectAccessible(page);

  await suggested.click();
  await expect(composer).toHaveValue(`@${helper} `);
});

/** Drags files over the target, checks the page says they can be dropped, and drops them. */
const drop = async (page: Page, target: Locator, names: string[]) => {
  const dataTransfer = await page.evaluateHandle((fileNames) => {
    const data = new DataTransfer();

    for (const fileName of fileNames)
      data.items.add(new File(['City,Orders\n'], fileName, { type: 'text/csv' }));

    return data;
  }, names);

  await target.dispatchEvent('dragover', { dataTransfer });
  await expect(page.getByText('Drop files to attach them')).toBeVisible();
  await expectAccessible(page);
  await target.dispatchEvent('drop', { dataTransfer });
  await expect(page.getByText('Drop files to attach them')).toBeHidden();
};

test('files dropped on a conversation or a thread are attached to the message there', async ({
  page,
  api,
}) => {
  const name = `drop-${unique()}`;
  const channel = await api.chat.create({ name });

  await api.chatMessages.send({ channelId: channel.id, body: 'Send the files here' });
  await page.goto(`/channels/${channel.id}`);

  const main = page.getByRole('main');
  const thread = main.getByRole('complementary', { name: 'Thread' });
  const message = main.locator('[id^="message-"]').filter({ hasText: 'Send the files here' });

  await drop(page, message, ['leads.csv', 'orders.csv']);

  const composer = main.getByRole('textbox', { name: `Message #${name}` });

  await expect(main.getByText('leads.csv')).toBeVisible();
  await expect(main.getByText('orders.csv')).toBeVisible();
  await expect(composer).toBeFocused();
  await composer.press('Enter');
  await expect(main.locator('[id^="message-"]').filter({ hasText: 'orders.csv' })).toBeVisible();

  await message.hover();
  await message.getByRole('button', { name: 'Reply in thread' }).click();
  await drop(page, thread.getByText('Send the files here'), ['reply.csv']);
  await expect(thread.getByText('reply.csv')).toBeVisible();
  await thread.getByRole('textbox', { name: 'Reply…' }).press('Enter');
  await expect(thread.locator('[id^="message-"]').filter({ hasText: 'reply.csv' })).toBeVisible();
});
