import type { Page } from '@playwright/test';
import { z } from 'zod';
import { connectFakeModel } from './assistantPanel';
import { coreClient, expect, expectAccessible, test, unique } from './fixtures';
import { showInstalled } from './installedPlugins';
import { signInAsNewMember } from './newMember';
import { title, toProfile } from './onboardingSteps';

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

test('an invited member picks their role, first goal and updates, one screen at a time', async ({
  browser,
  api,
  baseURL,
}) => {
  test.setTimeout(60_000);

  const page = await signInAsNewMember(browser, api);

  await expect(title(page, 'Choose your language')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Step 1 of 5' })).toHaveText(
    'LanguageProfileRoleGoalUpdates',
  );
  await expectAccessible(page);
  await toProfile(page);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'What is your role?')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('radio', { name: /^Sales/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'What do you want to do first?')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('radio', { name: /^Track leads/ }).click();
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
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Enter workspace' }).click();
  await expect(page).toHaveURL(/\/contacts\/leads$/);

  const panel = assistant(page);

  await expect(panel.getByRole('heading', { name: 'Ask me anything' })).toBeVisible();
  await expect(panel.getByRole('list', { name: 'Suggestions' }).getByRole('button')).toHaveText([
    'Track leads',
    'What can you do?',
    'Show me around',
    'Who is on our team?',
  ]);
  await expect(panel.getByRole('textbox', { name: 'Message' })).toBeFocused();
  await expectAccessible(page);

  const own = coreClient(page.request, baseURL);

  await expect(own.auth.me()).resolves.toMatchObject({
    user: { onboardedAt: expect.any(String), fullName: 'Mia Member' },
    appearance: { startPage: null },
  });
  await expect(own.notifications.settings()).resolves.toMatchObject({ email: false });
  await expect(own.assistant.memories()).resolves.toMatchObject({
    data: expect.arrayContaining([
      expect.objectContaining({ key: 'member_profile', content: 'Sales' }),
      expect.objectContaining({ key: 'first_goal', content: 'Track leads' }),
    ]),
  });

  await page.context().close();
});

test('an invited member reads all five Mongolian steps on a phone', async ({ browser, api }) => {
  const page = await signInAsNewMember(browser, api);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('radio', { name: 'Монгол' }).click();

  const steps = page.getByRole('list', { name: '5-с 1-р алхам' }).getByRole('listitem');

  await expect(steps).toHaveText(['Хэл', 'Профайл', 'Үүрэг', 'Зорилго', 'Мэдэгдэл']);

  const names = await steps.locator('span:last-child:not(:empty)').evaluateAll((labels) =>
    labels.map((label) => {
      const { left, right } = label.getBoundingClientRect();

      return { left, right };
    }),
  );

  for (const [index, { left, right }] of names.entries()) {
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThan(names[index + 1]?.left ?? 390);
  }

  expect(names).toHaveLength(5);
  await expectAccessible(page);
  await page.context().close();
});

test('an invited member picks one of their plugins and erxes suggests it as the first goal', async ({
  browser,
  api,
  baseURL,
}) => {
  const page = await signInAsNewMember(browser, api);

  await expect(title(page, 'Choose your language')).toBeVisible();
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
  await toProfile(page);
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
  await expectAccessible(page);
  await page.getByRole('radio', { name: 'Frontline' }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'What do you want to do first?')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Frontline' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(title(page, 'Where should updates reach you?')).toBeVisible();

  const own = coreClient(page.request, baseURL);

  await expect(own.assistant.memories()).resolves.toMatchObject({
    data: expect.arrayContaining([
      expect.objectContaining({ key: 'member_profile', content: 'Frontline' }),
      expect.objectContaining({ key: 'first_goal', content: 'Frontline' }),
    ]),
  });

  await page.context().close();
});

test('a member who may not chat with the assistant gets four screens, without the role question', async ({
  browser,
  api,
  baseURL,
}) => {
  const role = await api.roles.create({
    name: `No assistant ${unique()}`,
    permissions: ['contacts.view'],
  });

  const page = await signInAsNewMember(browser, api, role.key);

  await expect(page.getByRole('list', { name: 'Step 1 of 4' })).toHaveText(
    'LanguageProfileGoalUpdates',
  );
  await toProfile(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'What do you want to do first?')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Step 3 of 4' })).toBeVisible();
  await expect(page.getByRole('radio', { name: /^Look around first/ })).toBeVisible();
  await page.getByRole('radio', { name: /^Track leads/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'Where should updates reach you?')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Enter workspace' }).click();
  await expect(page).toHaveURL(/\/contacts\/leads$/);
  await expect(page.getByRole('button', { name: 'Assistant', exact: true })).toBeHidden();
  await expect(assistant(page)).toBeHidden();

  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Customize' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeHidden();

  const own = coreClient(page.request, baseURL);

  await expect(own.auth.me()).resolves.toMatchObject({
    user: { onboardedAt: expect.any(String) },
    appearance: { startPage: null },
  });

  await page.context().close();
});
