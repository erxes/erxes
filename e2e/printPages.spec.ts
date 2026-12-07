import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// A page at an app's print address opens alone in its own tab: no top bar, and the app's tab
// keeps the address it had before, so switching back to the app never lands on the print page.

const lastLocations = (page: Page) =>
  page.evaluate(() => localStorage.getItem('erxes:tabs:last') ?? '');

test('a print page draws without the top bar and is never the app tab’s address', async ({
  page,
}) => {
  await page.goto('/contacts/customers');
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
  await expect.poll(() => lastLocations(page)).toContain('/contacts/customers');

  await page.goto('/contacts/print/sheet');
  await expect(page.locator('#main-content')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Settings' })).toHaveCount(0);
  expect(await lastLocations(page)).not.toContain('/print/');
});
