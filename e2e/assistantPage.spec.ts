import type { Page } from '@playwright/test';
import { ask, connectFakeModel, openAssistant, openChats } from './assistantPanel';
import { expect, expectAccessible, test, unique } from './fixtures';

test.beforeEach(connectFakeModel);

const THREAD = /[?&]thread=([\w-]+)/;

const openThread = async (page: Page) => {
  await expect(page).toHaveURL(THREAD);

  return THREAD.exec(page.url())?.[1] ?? '';
};

test('the page names the open chat in the address, shows a report beside it and goes back to the chat before', async ({
  page,
}) => {
  const main = page.getByRole('main');

  await page.goto('/assistant');
  await expect(
    main.getByRole('heading', { name: /^Good (morning|afternoon|evening)/ }),
  ).toBeVisible();
  await expectAccessible(page);

  await ask(main, 'Make a sales report for September');

  const report = await openThread(page);
  const canvas = main.getByRole('region', { name: 'September sales report' });

  await expect(canvas.locator('iframe').contentFrame().getByText('₮288.6K')).toBeVisible();
  await expect(
    main.getByRole('button', { name: /September sales report.*Won deals/ }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expectAccessible(page);

  await main.getByRole('button', { name: 'Close side panel' }).click();
  await expect(canvas).toBeHidden();

  const topic = `Plan the launch ${unique()}`;

  await main.getByRole('button', { name: 'New chat' }).click();
  await expect(page).toHaveURL(/\/assistant$/);
  await ask(main, topic);

  const plan = await openThread(page);

  expect(plan).not.toBe(report);

  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`thread=${report}$`));
  await expect(main.getByText('September sales report is ready.')).toBeVisible();

  const chats = await openChats(page);

  await expect(chats.locator(`a[href$="thread=${report}"]`)).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expectAccessible(page);

  await chats.getByRole('searchbox', { name: 'Search conversations' }).fill(topic.slice(-6));
  await expect(chats.getByRole('heading', { name: 'Results' })).toBeVisible();
  await expect(chats.locator(`a[href$="thread=${report}"]`)).toBeHidden();
  await chats.locator(`a[href$="thread=${plan}"]`).click();
  await expect(page).toHaveURL(new RegExp(`thread=${plan}$`));
  await expect(chats).toBeHidden();
});

test('a chat is renamed in its header and deleted from its row, leaving a new chat open', async ({
  page,
}) => {
  const main = page.getByRole('main');
  const title = `Roadmap ${unique()}`;

  await page.goto('/assistant');
  await ask(main, `Draft the roadmap ${unique()}`);

  const id = await openThread(page);

  await main
    .locator('header')
    .getByRole('button', { name: /^Draft the roadmap/ })
    .click();
  await main.getByRole('textbox', { name: 'Title' }).fill(title);
  await main.getByRole('textbox', { name: 'Title' }).press('Enter');
  await expect(main.locator('header').getByRole('button', { name: title })).toBeVisible();

  const row = (await openChats(page)).locator(`a[href$="thread=${id}"]`);

  await expect(row).toHaveText(title);

  await row.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();

  await expect(page).toHaveURL(/\/assistant$/);
  await expect(row).toBeHidden();
  await expect(
    main.getByRole('heading', { name: /^Good (morning|afternoon|evening)/ }),
  ).toBeVisible();
});

test('one button sends, steers the reply being written and stops it', async ({ page }) => {
  const panel = await openAssistant(page);
  const box = panel.getByRole('textbox', { name: 'Message' });
  const send = panel.getByRole('button', { name: 'Send', exact: true });
  const stop = panel.getByRole('button', { name: 'Stop', exact: true });

  await box.fill('Plan the launch week');
  await send.click();
  await expect(stop).toBeVisible();
  await expect(send).toBeHidden();

  await box.fill('Hello there');
  await expect(stop).toBeHidden();
  await expectAccessible(page);

  // Its second click lands on Stop, which takes Send's place, and stops nothing.
  await send.dblclick();
  await expect(panel.getByText('It reads this after its current step')).toBeVisible();
  await expect(stop).toBeVisible();
  await expect(panel.getByText('Hello! How can I help?')).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText('Launch week is planned.')).toBeVisible();

  await ask(panel, 'Plan the launch week again');
  await stop.click();
  await expect(stop).toBeHidden();
  await expect(send).toBeDisabled();
});
