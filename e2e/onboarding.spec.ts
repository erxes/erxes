import type { Page } from '@playwright/test';
import { z } from 'zod';
import { connectFakeModel } from './assistantPanel';
import { expect, expectAccessible, test } from './fixtures';

const Member = z.looseObject({});

const Session = z.looseObject({ user: Member });

const asNewOwner = async (page: Page) => {
  await page.route('**/core/v1/auth/me', async (route) => {
    const response = await route.fetch();
    const session = Session.parse(await response.json());

    await route.fulfill({
      response,
      json: { ...session, user: { ...session.user, onboardedAt: null } },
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

test.beforeEach(connectFakeModel);

test('a new owner sets up the workspace one question at a time, with the plan in a rail', async ({
  page,
}) => {
  await asNewOwner(page);
  await page.goto('/welcome');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  const plan = page.getByRole('complementary').getByRole('list', { name: 'Plan' });
  const question = (name: string) => page.getByRole('heading', { name, level: 2 });

  await expect(question('What kind of business is E2E Org?')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip to workspace' })).toBeVisible();
  await expect(page.getByText('Start setting up E2E Org.')).toBeHidden();
  await expectAccessible(page);

  await page.getByRole('radio', { name: /^Store/ }).click();

  await expect(question('What should we set up first?')).toBeVisible();
  await expect(question('What kind of business is E2E Org?')).toBeHidden();
  await page.getByRole('checkbox', { name: /^Products/ }).click();
  await page.getByRole('button', { name: 'Make my plan' }).click();

  await expect(question('Where do customers message you?')).toBeVisible();
  await expect(page.getByText('Step 1 of 2')).toBeVisible();
  await expect(plan.getByRole('listitem').filter({ hasText: 'Inbox channels' })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();

  await expect(question('Drop your customer list')).toBeVisible();
  await expect(plan.getByRole('listitem').filter({ hasText: 'Import customers' })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await page.locator('input[type="file"]').setInputFiles({
    name: 'customers.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('name,email\nAda,ada@example.com\n'),
  });
  await expect(page.getByTitle('customers.csv')).toBeVisible();
  await page.getByRole('button', { name: 'Import', exact: true }).click();

  await expect(question('E2E Org is ready')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Inbox channels' })).toBeVisible();
  await expect(plan.getByRole('listitem')).toHaveCount(3);
  await expect(plan.locator('[aria-current]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Enter workspace' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Keep setting up' })).toBeVisible();
  await expectAccessible(page);
});
