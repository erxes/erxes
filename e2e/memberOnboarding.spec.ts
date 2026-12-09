import type { Browser, Page } from '@playwright/test';
import { connectFakeModel } from './assistantPanel';
import {
  coreClient,
  expect,
  expectAccessible,
  expectAccessibleInBothThemes,
  test,
  unique,
} from './fixtures';

const PASSWORD = `Mm-${unique()}${unique()}-1`;

const signInAsNewMember = async (browser: Browser, api: ReturnType<typeof coreClient>) => {
  const email = `member-${unique()}@e2e.test`;

  await api.users.invite({ email, password: PASSWORD, fullName: 'Mia Member' });

  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();

  await page.goto('/');
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();

  return page;
};

const question = (page: Page, name: string) => page.getByRole('heading', { name, level: 2 });

test.beforeEach(connectFakeModel);

test('an invited member sets up their own start page and notifications, one question at a time', async ({
  browser,
  api,
  baseURL,
}) => {
  const page = await signInAsNewMember(browser, api);
  const plan = page.getByRole('complementary').getByRole('list', { name: 'Plan' });

  await expect(page.getByRole('heading', { name: 'Welcome to E2E Org', level: 1 })).toBeVisible();
  await expect(page.getByText('Invite teammates')).toBeHidden();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(question(page, 'What is your role?')).toBeVisible();
  await expect(page.getByText('Start my personal setup in E2E Org.')).toBeHidden();
  await expectAccessibleInBothThemes(page);
  await page.getByRole('radio', { name: /^Sales/ }).click();

  await expect(question(page, 'What will you work on first?')).toBeVisible();
  await expectAccessibleInBothThemes(page);
  await page.getByRole('checkbox', { name: /^Contacts/ }).click();
  await page.getByRole('button', { name: 'Make my plan' }).click();

  await expect(question(page, 'Where should erxes open for you?')).toBeVisible();
  await expect(page.getByText('Step 1 of 2')).toBeVisible();
  await expect(plan.getByRole('listitem').filter({ hasText: 'Start page' })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await page.getByRole('radio', { name: /^Contacts/ }).click();

  await expect(question(page, 'Where should updates reach you?')).toBeVisible();
  await expect(page.getByText('Step 2 of 2')).toBeVisible();
  await page.getByRole('radio', { name: /^Inbox only/ }).click();

  await expect(question(page, 'You’re all set')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Workspace set up by the owner' })).toBeVisible();
  await expect(plan.locator('[aria-current]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Keep setting up' })).toBeHidden();
  await expectAccessibleInBothThemes(page);

  await page.getByRole('button', { name: 'Enter workspace' }).click();
  await expect(page).toHaveURL(/\/contacts\/customers$/);

  const own = coreClient(page.request, baseURL);

  await expect(own.auth.me()).resolves.toMatchObject({
    user: { onboardedAt: expect.any(String) },
    appearance: { startPage: 'contacts' },
  });
  await expect(own.notifications.settings()).resolves.toMatchObject({ email: false });

  await page.context().close();
});
