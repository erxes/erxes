import { connectFakeModel } from './assistantPanel';
import { hire } from './employee';
import { expect, expectAccessible, test, unique } from './fixtures';

test.beforeEach(connectFakeModel);

test('a report made in chat is one line that opens it in a side panel, and is kept in Files', async ({
  page,
  api,
}) => {
  const name = `Nomin ${unique()}`;
  const { id } = await hire(api, name);
  const main = page.getByRole('main');

  await page.goto(`/ai-team/${id}`);
  const composer = main.getByRole('textbox', { name: `Message ${name}` });

  await composer.fill('Make a sales report for September');
  await composer.press('Enter');

  const line = main.getByRole('button', {
    name: 'September sales report Won deals and revenue by city',
  });

  const opened = main.getByRole('region', { name: 'September sales report' });

  await expect(line).toHaveAttribute('aria-pressed', 'false');
  await expect(main.locator('iframe')).toHaveCount(0);
  await line.click();
  await expect(opened.locator('iframe').contentFrame().getByText('₮288.6K')).toBeVisible();
  await expect(line).toHaveAttribute('aria-pressed', 'true');
  await expect(composer).toBeVisible();
  await expectAccessible(page);

  await page.reload();
  await expect(opened).toBeVisible();
  await opened.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(opened).toBeHidden();

  // Narrow, it takes the conversation's place, and gives it back.
  await page.setViewportSize({ width: 800, height: 900 });
  await line.click();
  await expect(opened).toBeVisible();
  await expect(composer).toBeHidden();
  await expectAccessible(page);
  await opened.getByRole('button', { name: 'Back to the conversation' }).click();
  await expect(composer).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });

  await main.getByRole('tab', { name: 'Files', exact: true }).click();
  await main.getByRole('button', { name: /September-sales-report/ }).click();
  await expect(main.locator('iframe').contentFrame().getByText('₮288.6K')).toBeVisible();
  await expect(main.getByRole('button', { name: 'Download' })).toBeVisible();
  await expectAccessible(page);
});

test('a file opened from a thread gives the place back to it when closed', async ({
  page,
  api,
}) => {
  const name = `Tuya ${unique()}`;
  const { userId } = await hire(api, name);
  const channel = await api.chat.create({ name: `files-${unique()}`, memberIds: [userId] });
  const root = await api.chatMessages.send({ channelId: channel.id, body: 'Monthly numbers' });

  await api.chatMessages.send({
    channelId: channel.id,
    threadId: root.id,
    body: `@${name} Make a sales report`,
    mentions: [userId],
  });

  await page.goto(`/channels/${channel.id}?thread=${root.id}`);
  const main = page.getByRole('main');
  const thread = main.getByRole('complementary', { name: 'Thread' });

  await thread.getByRole('button', { name: /September sales report/ }).click();
  const opened = main.getByRole('region', { name: 'September sales report' });

  await expect(opened).toBeVisible();
  await expect(thread).toBeHidden();
  await opened.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(thread.getByText('Monthly numbers')).toBeVisible();
});
