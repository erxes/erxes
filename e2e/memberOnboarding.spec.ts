import type { Browser, Page } from '@playwright/test';
import { z } from 'zod';
import { connectFakeModel } from './assistantPanel';
import { coreClient, expect, expectAccessibleInBothThemes, test, unique } from './fixtures';
import { showInstalled } from './installedPlugins';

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

const Session = z.looseObject({ permissions: z.array(z.string()) });

const grant = (page: Page, permissions: string[]) =>
  page.route('**/core/v1/auth/me', async (route) => {
    const response = await route.fetch();
    const session = Session.parse(await response.json());

    await route.fulfill({
      response,
      json: { ...session, permissions: [...session.permissions, ...permissions] },
    });
  });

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
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'Where should erxes open first?')).toBeVisible();
  await expectAccessibleInBothThemes(page);
  await page.getByRole('radio', { name: /^Contacts/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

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

test('an invited member picks one of their plugins and erxes offers to open on it', async ({
  browser,
  api,
  baseURL,
}) => {
  const page = await signInAsNewMember(browser, api);

  await expect(title(page, 'Welcome to E2E Org')).toBeVisible();
  await showInstalled(page, [
    { config: { name: 'sales', path: 'sales' }, icon: 'M3 17l6 -6l4 4l8 -8M14 7l7 0l0 7' },
    {
      config: { name: 'frontline', path: 'frontline' },
      icon: 'M21 14l-3 -3h-7a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1h9a1 1 0 0 1 1 1v10M14 15v2a1 1 0 0 1 -1 1h-7l-3 3v-10a1 1 0 0 1 1 -1h2',
    },
    { config: { name: 'hr', path: 'hr' }, icon: 'M4 4h16v16h-16z' },
  ]);
  await grant(page, ['sales.deals.view', 'frontline.inbox.view']);
  await page.reload();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'What is your role?')).toBeVisible();
  await expect(page.getByRole('radio')).toHaveText([
    'Sales',
    'Frontline',
    /^Support/,
    /^Marketing/,
    /^Operations/,
    /^Management/,
    'Other',
  ]);
  await expectAccessibleInBothThemes(page);
  await page.getByRole('radio', { name: 'Frontline' }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'Where should erxes open first?')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Frontline' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expectAccessibleInBothThemes(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(title(page, 'Where should updates reach you?')).toBeVisible();

  const own = coreClient(page.request, baseURL);

  await expect(own.auth.me()).resolves.toMatchObject({ appearance: { startPage: 'frontline' } });
  await expect(own.assistant.memories()).resolves.toMatchObject({
    data: [expect.objectContaining({ key: 'member_profile', content: 'Frontline' })],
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
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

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
