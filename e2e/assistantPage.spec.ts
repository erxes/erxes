import type { Page } from '@playwright/test';
import { ask, connectFakeModel } from './assistantPanel';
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
  const rail = main.getByRole('navigation', { name: 'Conversations' });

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
  await expect(rail.locator(`a[href$="thread=${report}"]`)).toHaveAttribute('aria-current', 'page');
  await expectAccessible(page);

  await main.getByRole('button', { name: 'Close side panel' }).click();
  await expect(canvas).toBeHidden();

  const topic = `Plan the launch ${unique()}`;

  await rail.getByRole('button', { name: 'New chat' }).click();
  await expect(page).toHaveURL(/\/assistant$/);
  await ask(main, topic);

  const plan = await openThread(page);

  expect(plan).not.toBe(report);
  await expect(rail.locator(`a[href$="thread=${plan}"]`)).toHaveAttribute('aria-current', 'page');

  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`thread=${report}$`));
  await expect(main.getByText('September sales report is ready.')).toBeVisible();
  await expect(rail.locator(`a[href$="thread=${report}"]`)).toHaveAttribute('aria-current', 'page');

  await rail.getByRole('searchbox', { name: 'Search conversations' }).fill(topic.slice(-6));
  await expect(rail.getByRole('heading', { name: 'Results' })).toBeVisible();
  await expect(rail.locator(`a[href$="thread=${plan}"]`)).toBeVisible();
  await expect(rail.locator(`a[href$="thread=${report}"]`)).toBeHidden();
});

test('a chat is renamed in its header and deleted from its row, leaving a new chat open', async ({
  page,
}) => {
  const main = page.getByRole('main');
  const rail = main.getByRole('navigation', { name: 'Conversations' });
  const title = `Roadmap ${unique()}`;

  await page.goto('/assistant');
  await ask(main, `Draft the roadmap ${unique()}`);

  const id = await openThread(page);
  const row = rail.locator(`a[href$="thread=${id}"]`);

  await main
    .locator('header')
    .getByRole('button', { name: /^Draft the roadmap/ })
    .click();
  await main.getByRole('textbox', { name: 'Title' }).fill(title);
  await main.getByRole('textbox', { name: 'Title' }).press('Enter');
  await expect(row).toHaveText(title);
  await expect(main.locator('header').getByRole('button', { name: title })).toBeVisible();

  await row.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();

  await expect(page).toHaveURL(/\/assistant$/);
  await expect(row).toBeHidden();
  await expect(
    main.getByRole('heading', { name: /^Good (morning|afternoon|evening)/ }),
  ).toBeVisible();
});
