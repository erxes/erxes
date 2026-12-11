import type { Page } from '@playwright/test';
import { connectFakeModel } from './assistantPanel';
import { coreClient, expect, expectAccessibleInBothThemes, test as base } from './fixtures';
import { showInstalled } from './installedPlugins';
import { signInAsNewOwner } from './newMember';
import { title, toProfile } from './onboardingSteps';

const test = base.extend<{ owner: Page }>({
  owner: async ({ browser, api }, use) => {
    const page = await signInAsNewOwner(browser, api);

    await expect(title(page, 'Choose your language')).toBeVisible();
    await use(page);
    await page.context().close();
  },
});

const welcomePanel = (page: Page) => page.getByRole('complementary', { name: 'Assistant' });

test.describe.configure({ mode: 'default', timeout: 60_000 });

test.beforeEach(connectFakeModel);

test('a new owner answers five screens, then hands setup to the assistant', async ({
  owner: page,
  baseURL,
}) => {
  await expect(page.getByRole('list', { name: 'Step 1 of 5' })).toHaveText(
    'LanguageProfileBusinessGoalTeam',
  );
  await expect(page.getByRole('radio', { name: 'English' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.getByRole('button', { name: 'Back' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Skip to workspace' })).toBeVisible();
  await expectAccessibleInBothThemes(page);
  await toProfile(page);

  await expect(page.getByRole('list', { name: 'Step 2 of 5' })).toBeVisible();
  await expectAccessibleInBothThemes(page);
  await page.getByRole('button', { name: 'Back' }).click();
  await toProfile(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'What kind of business is E2E Org?')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Step 3 of 5' })).toBeVisible();
  await page.getByRole('radio', { name: /^Store/ }).click();
  await expect(page.getByRole('radio', { name: /^Store/ })).toHaveAttribute('aria-checked', 'true');
  await expect(title(page, 'What kind of business is E2E Org?')).toBeVisible();
  await expectAccessibleInBothThemes(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'What do you want to do first?')).toBeVisible();
  await expectAccessibleInBothThemes(page);
  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByRole('radio', { name: /^Store/ })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('radio', { name: /^Track leads/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'Invite your team')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Step 5 of 5' })).toBeVisible();
  await expect(page.getByText('Connect AI')).toBeHidden();
  await expectAccessibleInBothThemes(page);

  await page.reload();
  await expect(title(page, 'Invite your team')).toBeVisible();

  await page.getByRole('button', { name: 'Set up with AI' }).click();

  await expect(page).toHaveURL(/\/contacts\/leads$/);
  await expect(
    page.getByText('Set up E2E Org with me. Business: Store. First: Track leads.'),
  ).toBeVisible();
  await expect(page.getByText('Let’s set up E2E Org, one step at a time.')).toBeVisible();

  const own = coreClient(page.request, baseURL);

  await expect(own.auth.me()).resolves.toMatchObject({
    user: { onboardedAt: expect.any(String) },
    appearance: { startPage: null },
  });
  await expect(own.assistant.memories()).resolves.toMatchObject({
    data: expect.arrayContaining([
      expect.objectContaining({ key: 'business_profile', content: 'Store' }),
      expect.objectContaining({ key: 'first_goal', content: 'Track leads' }),
    ]),
  });
});

test('a new owner picks the business a plugin brings', async ({ owner: page, baseURL }) => {
  await showInstalled(page, [
    {
      config: {
        name: 'hotel',
        path: 'hotel',
        onboarding: {
          businessKinds: [{ key: 'hotel', label: 'Hotel', hint: 'Rooms and guests' }],
          goals: [{ key: 'book', label: 'Take a booking', hint: 'Rooms and dates' }],
        },
      },
      icon: 'M3 21h18M5 21v-14l8 -4v18M19 21v-10l-6 -4M9 9v.01M9 12v.01M9 15v.01',
    },
  ]);
  await page.reload();
  await toProfile(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(title(page, 'What kind of business is E2E Org?')).toBeVisible();
  await expect(page.getByRole('radio').first()).toHaveText('HotelRooms and guests');
  await expectAccessibleInBothThemes(page);
  await page.getByRole('radio', { name: /^Hotel/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'What do you want to do first?')).toBeVisible();
  await expect(page.getByRole('radio').first()).toHaveText('Take a bookingRooms and dates');
  await expect(page.getByRole('radio').first()).toHaveAttribute('aria-checked', 'true');
  await expectAccessibleInBothThemes(page);

  const own = coreClient(page.request, baseURL);

  await expect(own.assistant.memories()).resolves.toMatchObject({
    data: [expect.objectContaining({ key: 'business_profile', content: 'Hotel' })],
  });
});

test('a new owner who enters the workspace lands on their goal, which the assistant leads with', async ({
  owner: page,
}) => {
  await toProfile(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('radio', { name: /^Store/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('radio', { name: /^Import customers/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(title(page, 'Invite your team')).toBeVisible();
  await page.getByRole('button', { name: 'Enter workspace' }).click();

  await expect(page).toHaveURL(/\/contacts\/customers$/);

  const panel = welcomePanel(page);

  await expect(panel.getByRole('heading', { name: 'Ask me anything' })).toBeVisible();
  await expect(panel.getByRole('list', { name: 'Suggestions' }).getByRole('button')).toHaveText([
    'Import customers',
    'What can you do?',
    'Show me around',
    'Who is on our team?',
  ]);
  await expect(panel.getByRole('textbox', { name: 'Message' })).toBeFocused();
  await expectAccessibleInBothThemes(page);

  await page.reload();
  await expect(panel.getByRole('heading', { name: 'How can I help?' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Import customers' })).toBeHidden();
});

test('a new owner picks Mongolian and onboards in it', async ({ owner: page }) => {
  await page.getByRole('radio', { name: 'Монгол' }).click();

  await expect(title(page, 'Хэлээ сонгоно уу')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Монгол' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('html')).toHaveAttribute('lang', 'mn');
  await expect(page.getByRole('list', { name: '5-с 1-р алхам' })).toHaveText(
    'ХэлПрофайлБизнесЗорилгоБаг',
  );
  await expectAccessibleInBothThemes(page);

  await page.reload();
  await expect(title(page, 'Хэлээ сонгоно уу')).toBeVisible();
  await page.getByRole('button', { name: 'Үргэлжлүүлэх' }).click();

  await expect(title(page, 'E2E Org-д тавтай морил')).toBeVisible();
  await page.getByRole('textbox', { name: 'Таны нэр' }).fill('Номин');
  await expectAccessibleInBothThemes(page);
  await page.getByRole('button', { name: 'Үргэлжлүүлэх' }).click();

  await page.getByRole('radio', { name: /^Үйлчилгээ/ }).click();
  await page.getByRole('button', { name: 'Үргэлжлүүлэх' }).click();

  await expect(title(page, 'Юунаас эхлэх вэ?')).toBeVisible();
  await page.getByRole('radio', { name: /^Бараа, үйлчилгээ нэмэх/ }).click();
  await expectAccessibleInBothThemes(page);
  await page.getByRole('button', { name: 'Үргэлжлүүлэх' }).click();

  await expect(title(page, 'Багаа урих')).toBeVisible();
  await page.getByRole('button', { name: 'Ажлын орчин руу орох' }).click();
  await expect(page).toHaveURL(/\/products$/);

  const panel = page.locator('#assistant-panel');

  await expect(panel.getByRole('heading', { name: 'Надаас юу ч асуугаарай' })).toBeVisible();
  await panel.getByRole('button', { name: 'Бараа, үйлчилгээ нэмэх' }).click();
  await expect(
    panel.getByText('Би эхлээд «Бараа, үйлчилгээ нэмэх» хиймээр байна. Туслаач.'),
  ).toBeVisible();
});

test('a new owner without AI opens Connect AI on the last screen', async ({ owner: page }) => {
  await page.route('**/core/v1/assistant/providers', (route) =>
    route.fulfill({ json: { data: [], locked: false } }),
  );
  await toProfile(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('radio', { name: /^Store/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByRole('radio', { name: /^Import customers/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(title(page, 'Invite your team')).toBeVisible();
  await page.getByText('Connect AI', { exact: true }).click();
  await expect(page.getByRole('radiogroup', { name: 'Connect AI' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Set up with AI' })).toBeHidden();
  await expectAccessibleInBothThemes(page);
});
