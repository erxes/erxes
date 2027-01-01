import type { Page } from '@playwright/test';
import { ask, connectFakeModel, openAssistant } from './assistantPanel';
import { expect, expectAccessible, test } from './fixtures';

test.beforeEach(connectFakeModel);

const guide = (page: Page) => page.getByRole('region', { name: 'Guide' });

const startTour = async (page: Page) => {
  const panel = await openAssistant(page, '/contacts/customers');

  await ask(panel, 'Show me around contacts');
  await expect(guide(page).getByText('Saved views')).toBeVisible();

  return panel;
};

test('a tour walks the member over two pages and its chat card offers it again', async ({
  page,
}) => {
  test.setTimeout(60_000);

  const panel = await startTour(page);
  const card = guide(page);

  await expect(panel.getByText('Find your way in Contacts')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Running' })).toBeDisabled();
  await expect(card.getByRole('button', { name: 'Back' })).toBeHidden();
  await expect(card.getByRole('button', { name: 'Next' })).toBeFocused();
  await expectAccessible(page);

  await card.getByRole('button', { name: 'Next' }).click();
  await expect(card.getByText('Filter the list')).toBeVisible();
  // The docked panel covers nothing, so it stays beside what the tour shows.
  await expect(panel).toBeVisible();
  await page.getByRole('button', { name: 'Filter', exact: true }).click({ trial: true });

  await page.keyboard.press('ArrowRight');
  await expect(card.getByText('Open Companies')).toBeVisible();
  await expect(card.getByText('Click it')).toBeVisible();
  await expectAccessible(page);

  await page.mouse.click(640, 600);
  await expect(card.getByText('Click it')).toBeVisible();

  await page.getByRole('link', { name: 'Companies', exact: true }).first().click();
  await expect(page).toHaveURL(/\/contacts\/companies$/);
  await expect(card.getByText('Add a company')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Done' })).toBeFocused();

  await page.keyboard.press('ArrowLeft');
  await expect(page).toHaveURL(/\/contacts\/customers$/);
  await expect(card.getByText('Click it')).toBeVisible();
  await page.getByRole('link', { name: 'Companies', exact: true }).first().click();
  await card.getByRole('button', { name: 'Done' }).click();

  await expect(card).toBeHidden();
  await expect(panel).toBeVisible();

  await panel.getByRole('button', { name: 'Replay' }).click();
  await expect(page).toHaveURL(/\/contacts\/customers$/);
  await expect(card.getByText('Saved views')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(panel.getByRole('button', { name: 'Start' })).toBeVisible();
});

test('on a phone the panel steps aside and the card is a sheet away from its target', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  const panel = await openAssistant(page, '/contacts/customers');

  await ask(panel, 'Show me around contacts');

  const card = guide(page);

  await expect(card.getByText('Saved views')).toBeVisible();
  await expect(panel).toBeHidden();

  const box = await card.boundingBox();

  expect(box?.x).toBe(12);
  expect(box?.width).toBe(366);
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(844);
  await expectAccessible(page);

  await card.getByRole('button', { name: 'End tour' }).click();
  await expect(panel).toBeVisible();
});
