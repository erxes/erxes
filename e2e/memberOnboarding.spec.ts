import type { Browser, Page } from '@playwright/test';
import { connectFakeModel } from './assistantPanel';
import { coreClient, expect, expectAccessibleInBothThemes, test, unique } from './fixtures';

const PASSWORD = `Mm-${unique()}${unique()}-1`;

const signInAsNewMember = async (
  browser: Browser,
  api: ReturnType<typeof coreClient>,
  role?: string,
) => {
  const email = `member-${unique()}@e2e.test`;

  await api.users.invite({
    email,
    password: PASSWORD,
    fullName: 'Mia Member',
    ...(role ? { role } : {}),
  });

  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();

  await page.goto('/');
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();

  return page;
};

const title = (page: Page, name: string) => page.getByRole('heading', { name, level: 1 });

const assistant = (page: Page) => page.getByRole('complementary', { name: 'Assistant' });

test.beforeEach(connectFakeModel);

test('an invited member picks their role, start page and updates, one screen at a time', async ({
  browser,
  api,
  baseURL,
}) => {
  const page = await signInAsNewMember(browser, api);

  await expect(title(page, 'Welcome to E2E Org')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Step 1 of 4' })).toBeVisible();
  await expectAccessibleInBothThemes(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'What is your role?')).toBeVisible();
  await expectAccessibleInBothThemes(page);
  await page.getByRole('radio', { name: /^Sales/ }).click();

  await expect(title(page, 'Where should erxes open first?')).toBeVisible();
  await expectAccessibleInBothThemes(page);
  await page.getByRole('radio', { name: /^Contacts/ }).click();

  await expect(title(page, 'Where should updates reach you?')).toBeVisible();
  await expect(page.getByText('Invite teammates')).toBeHidden();
  await expect(page.getByRole('radio', { name: /^Inbox and email/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.getByRole('radio', { name: /^Inbox only/ }).click();
  await expect(page.getByRole('radio', { name: /^Inbox only/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expectAccessibleInBothThemes(page);

  await page.getByRole('button', { name: 'Enter workspace' }).click();
  await expect(page).toHaveURL(/\/contacts\/customers$/);

  const panel = assistant(page);

  await expect(panel.getByRole('heading', { name: 'Ask me anything' })).toBeVisible();
  await expect(panel.getByRole('list', { name: 'Suggestions' }).getByRole('button')).toHaveText([
    'Where should I start?',
    'What can you do?',
    'Show me around',
    'Who is on our team?',
  ]);
  await expect(panel.getByRole('textbox', { name: 'Message' })).toBeFocused();
  await expectAccessibleInBothThemes(page);

  const own = coreClient(page.request, baseURL);

  await expect(own.auth.me()).resolves.toMatchObject({
    user: { onboardedAt: expect.any(String), fullName: 'Mia Member' },
    appearance: { startPage: 'contacts' },
  });
  await expect(own.notifications.settings()).resolves.toMatchObject({ email: false });
  await expect(own.assistant.memories()).resolves.toMatchObject({
    data: [expect.objectContaining({ key: 'member_profile', content: 'Sales' })],
  });

  await page.context().close();
});

test('a member who may not chat with the assistant gets three screens, without the role question', async ({
  browser,
  api,
  baseURL,
}) => {
  const role = await api.roles.create({
    name: `No assistant ${unique()}`,
    permissions: ['contacts.view'],
  });

  const page = await signInAsNewMember(browser, api, role.key);

  await expect(title(page, 'Welcome to E2E Org')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Step 1 of 3' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'Where should erxes open first?')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Step 2 of 3' })).toBeVisible();
  await page.getByRole('radio', { name: /^Home/ }).click();

  await expect(title(page, 'Where should updates reach you?')).toBeVisible();
  await expectAccessibleInBothThemes(page);
  await page.getByRole('button', { name: 'Enter workspace' }).click();
  await expect(page).not.toHaveURL(/\/welcome$/);
  await expect(page.getByRole('button', { name: 'Assistant', exact: true })).toBeHidden();
  await expect(assistant(page)).toBeHidden();

  const own = coreClient(page.request, baseURL);

  await expect(own.auth.me()).resolves.toMatchObject({
    user: { onboardedAt: expect.any(String) },
    appearance: { startPage: null },
  });

  await page.context().close();
});
