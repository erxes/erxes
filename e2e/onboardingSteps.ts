import type { Page } from '@playwright/test';
import { expect } from './fixtures';

export const title = (page: Page, name: string) => page.getByRole('heading', { name, level: 1 });

export const toProfile = async (page: Page) => {
  await expect(title(page, 'Choose your language')).toBeVisible();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(title(page, 'Welcome to E2E Org')).toBeVisible();
};
