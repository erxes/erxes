import { ask, connectFakeModel } from './assistantPanel';
import { giveFile, hire, pastSession } from './employee';
import { expect, expectAccessible, test, unique } from './fixtures';

test.beforeEach(connectFakeModel);

test("an employee's Files tab keeps an upload and opens it beside the list", async ({
  page,
  api,
}) => {
  const name = `Nara ${unique()}`;
  const { id } = await hire(api, name);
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
});

test("a session with an employee shows its files and each sub-agent's session beside it", async ({
  page,
  api,
}) => {
  const name = `Nara ${unique()}`;
  const { id, userId } = await hire(api, name);
  const main = page.getByRole('main');
  const tree = main.getByRole('navigation', { name: 'Files' });

  await giveFile(api, page.request, { actsAs: userId, path: 'playbook.md', body: '# Call first' });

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
});

test("on a narrow screen a sub-agent's session takes the place of the chat", async ({
  page,
  api,
}) => {
  const name = `Nara ${unique()}`;
  const { userId } = await hire(api, name);

  const { threadId } = await pastSession(
    api,
    userId,
    `Have a subagent look up customers and try to add ${name}`,
  );

  const subagent = async () => (await api.assistant.subagents({ threadId })).data[0];

  await expect.poll(async () => (await subagent())?.status).toBe('done');

  const main = page.getByRole('main');
  const session = page.getByTestId('subagent-session');

  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto(`/assistant?thread=${threadId}&sub=${(await subagent())?.conversationId}`);
  await expect(session.getByRole('heading', { name: 'Look up customers' })).toBeVisible();
  await expect(main.getByRole('textbox', { name: 'Message' })).toBeHidden();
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
