import type { Locator, Page } from '@playwright/test';
import { expect } from './fixtures';

/** Opens the page picker from a chat: its tab in the top bar, and its bar over the page. */
export const openPicker = async (page: Page, composer: Locator) => {
  const name = 'Select part of the page';

  await composer.getByRole('button', { name }).click();

  const bar = page.getByRole('region', { name });
  const tab = page.getByRole('tab', { name: /^Select from / });

  await expect(bar).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Done' })).toBeDisabled();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  expect(page.context().pages()).toHaveLength(1);

  return { tab, bar };
};
