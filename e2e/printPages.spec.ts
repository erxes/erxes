import type { Page } from '@playwright/test';
import { expect, expectAccessible, test } from './fixtures';

// A print page (`/<app>/print/...`) opens in its own browser tab inside the usual frame. The app
// tab never returns to it, and on paper the frame stays out and nothing is cut off.

const lastLocations = (page: Page) =>
  page.evaluate(() => localStorage.getItem('erxes:tabs:last') ?? '');

/** The boxes around the page that hide part of what they hold. */
const clippingBoxes = (page: Page) =>
  page.evaluate(() => {
    const clipping: string[] = [];

    for (let box = document.querySelector('#main-content'); box; box = box.parentElement) {
      const { overflowY } = getComputedStyle(box);

      if (overflowY !== 'visible' && box.scrollHeight > box.clientHeight) {
        clipping.push(box.tagName.toLowerCase() + (box.id ? `#${box.id}` : ''));
      }
    }

    return clipping;
  });

test('a print page in its own tab is never the app tab’s address', async ({ page, context }) => {
  await page.goto('/contacts/customers');
  await expect.poll(() => lastLocations(page)).toContain('/contacts/customers');
  await expectAccessible(page);

  const report = await context.newPage();

  await report.goto('/contacts/print/sheet');
  await expect(report.locator('#main-content')).toBeVisible();
  await expectAccessible(report);
  expect(await lastLocations(report)).toContain('/contacts/customers');
  expect(await lastLocations(report)).not.toContain('/print/');
});

test('a printed page leaves out the top bar and cuts nothing off', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 240 });
  await page.goto('/contacts/customers');
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
  await expectAccessible(page);

  await page.emulateMedia({ media: 'print' });

  await expect(page.getByRole('button', { name: 'Settings' })).toBeHidden();
  expect(await clippingBoxes(page)).toEqual([]);
});
