import type { Locator, Page } from '@playwright/test';
import { expect } from './fixtures';

export const openPicker = async (page: Page, composer: Locator) => {
  const name = 'Select part of the page';

  const [tab] = await Promise.all([
    page.context().waitForEvent('page'),
    composer.getByRole('button', { name }).click(),
  ]);

  const bar = tab.getByRole('region', { name });

  await expect(bar).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Done' })).toBeDisabled();

  return { tab, bar };
};
