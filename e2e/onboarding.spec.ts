import type { Page } from '@playwright/test';
import { z } from 'zod';
import { connectFakeModel } from './assistantPanel';
import type { coreClient } from './fixtures';
import { expect, expectAccessibleInBothThemes, test } from './fixtures';
import { showInstalled } from './installedPlugins';

const Member = z.looseObject({});

const Session = z.looseObject({ user: Member });

const asNewOwner = async (page: Page) => {
  let onboarded = false;

  await page.route('**/core/v1/auth/onboarded', async (route) => {
    onboarded = true;
    await route.continue();
  });
  await page.route('**/core/v1/auth/me', async (route) => {
    const response = await route.fetch();
    const session = Session.parse(await response.json());

    await route.fulfill({
      response,
      json: onboarded ? session : { ...session, user: { ...session.user, onboardedAt: null } },
    });
  });
  await page.route('**/core/v1/users/*', async (route) => {
    const response = await route.fetch({
      headers: { ...(await route.request().allHeaders()), 'sec-fetch-site': 'same-origin' },
    });

    const member = Member.parse(await response.json());

    await route.fulfill({ response, json: { ...member, onboardedAt: null } });
  });
};

const forgetAnswers = async (api: ReturnType<typeof coreClient>) => {
  await api.auth.updateAppearance({ startPage: null });

  const { data } = await api.assistant.memories();

  for (const memory of data.filter(({ key }) => key === 'business_profile')) {
    await api.assistant.removeMemory({ id: memory.id });
  }
};

const title = (page: Page, name: string) => page.getByRole('heading', { name, level: 1 });

const welcomePanel = (page: Page) => page.getByRole('complementary', { name: 'Assistant' });

test.describe.configure({ mode: 'default' });

test.beforeEach(connectFakeModel);

test('a new owner answers four screens, then hands setup to the assistant', async ({
  page,
  api,
}) => {
  test.setTimeout(60_000);

  await forgetAnswers(api);
  await asNewOwner(page);
  await page.goto('/welcome');

  try {
    await expect(title(page, 'Welcome to E2E Org')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Step 1 of 4' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Skip to workspace' })).toBeVisible();
    await expectAccessibleInBothThemes(page);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();

    await expect(title(page, 'What kind of business is E2E Org?')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Step 2 of 4' })).toBeVisible();
    await page.getByRole('radio', { name: /^Store/ }).click();
    await expect(page.getByRole('radio', { name: /^Store/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(title(page, 'What kind of business is E2E Org?')).toBeVisible();
    await expectAccessibleInBothThemes(page);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();

    await expect(title(page, 'Where should erxes open first?')).toBeVisible();
    await expectAccessibleInBothThemes(page);
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.getByRole('radio', { name: /^Store/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('radio', { name: /^Contacts/ }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();

    await expect(title(page, 'Invite your team')).toBeVisible();
    await expect(page.getByRole('list', { name: 'Step 4 of 4' })).toBeVisible();
    await expect(page.getByText('Connect AI')).toBeHidden();
    await expectAccessibleInBothThemes(page);

    await page.reload();
    await expect(title(page, 'Invite your team')).toBeVisible();

    await page.getByRole('button', { name: 'Set up with AI' }).click();

    await expect(page).toHaveURL(/\/contacts\/customers$/);
    await expect(
      page.getByText('Set up E2E Org with me. Business: Store. erxes opens on: Contacts.'),
    ).toBeVisible();
    await expect(page.getByText('Let’s set up E2E Org, one step at a time.')).toBeVisible();

    await expect(api.auth.me()).resolves.toMatchObject({
      user: { onboardedAt: expect.any(String) },
      appearance: { startPage: 'contacts' },
    });
    await expect(api.assistant.memories()).resolves.toMatchObject({
      data: expect.arrayContaining([
        expect.objectContaining({ key: 'business_profile', content: 'Store' }),
      ]),
    });
  } finally {
    await forgetAnswers(api);
  }
});

test('a new owner picks the business a plugin brings', async ({ page, api }) => {
  await forgetAnswers(api);
  await asNewOwner(page);
  await showInstalled(page, [
    {
      config: {
        name: 'hotel',
        path: 'hotel',
        onboarding: {
          businessKinds: [{ key: 'hotel', label: 'Hotel', hint: 'Rooms and guests' }],
        },
      },
      icon: 'M3 21h18M5 21v-14l8 -4v18M19 21v-10l-6 -4M9 9v.01M9 12v.01M9 15v.01',
    },
  ]);
  await page.goto('/welcome');

  try {
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(title(page, 'What kind of business is E2E Org?')).toBeVisible();
    await expect(page.getByRole('radio').first()).toHaveText('HotelRooms and guests');
    await expectAccessibleInBothThemes(page);
    await page.getByRole('radio', { name: /^Hotel/ }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();

    await expect(title(page, 'Where should erxes open first?')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Hotel' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await expect(api.assistant.memories()).resolves.toMatchObject({
      data: expect.arrayContaining([
        expect.objectContaining({ key: 'business_profile', content: 'Hotel' }),
      ]),
    });
  } finally {
    await forgetAnswers(api);
  }
});

test('a new owner who enters the workspace is greeted by the assistant', async ({ page, api }) => {
  test.setTimeout(60_000);

  await forgetAnswers(api);
  await asNewOwner(page);
  await page.goto('/welcome');

  try {
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('radio', { name: /^Store/ }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('radio', { name: /^Contacts/ }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(title(page, 'Invite your team')).toBeVisible();
    await page.getByRole('button', { name: 'Enter workspace' }).click();

    await expect(page).toHaveURL(/\/contacts\/customers$/);

    const panel = welcomePanel(page);

    await expect(panel.getByRole('heading', { name: 'Ask me anything' })).toBeVisible();
    await expect(panel.getByRole('list', { name: 'Suggestions' }).getByRole('button')).toHaveText([
      'Set up E2E Org with me',
      'What can you do?',
      'Show me around',
      'Who is on our team?',
    ]);
    await expect(panel.getByRole('textbox', { name: 'Message' })).toBeFocused();
    await expectAccessibleInBothThemes(page);

    await page.reload();
    await expect(panel.getByRole('heading', { name: 'How can I help?' })).toBeVisible();
  } finally {
    await forgetAnswers(api);
  }
});

test('a new owner without AI opens Connect AI on the last screen', async ({ page, api }) => {
  await forgetAnswers(api);
  await asNewOwner(page);
  await page.route('**/core/v1/assistant/providers', (route) =>
    route.fulfill({ json: { data: [], locked: false } }),
  );
  await page.goto('/welcome');

  try {
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('radio', { name: /^Store/ }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.getByRole('radio', { name: /^Contacts/ }).click();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();

    await expect(title(page, 'Invite your team')).toBeVisible();
    await page.getByText('Connect AI', { exact: true }).click();
    await expect(page.getByRole('radiogroup', { name: 'Connect AI' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Set up with AI' })).toBeHidden();
    await expectAccessibleInBothThemes(page);
  } finally {
    await forgetAnswers(api);
  }
});
