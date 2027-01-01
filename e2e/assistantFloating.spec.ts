import { openAssistant } from './assistantPanel';
import { expect, test } from './fixtures';

test('the assistant docks beside the page, which narrows and keeps its header buttons in reach', async ({
  page,
}) => {
  await page.goto('/contacts/customers');

  const add = page.getByRole('button', { name: /Add Customer/ });

  await expect(add).toBeVisible();

  await page.getByRole('button', { name: 'Assistant', exact: true }).click();
  const panel = page.getByRole('complementary', { name: 'Assistant' });

  await expect(panel).toBeVisible();
  await expect(async () => {
    const button = await add.boundingBox();

    expect((button?.x ?? 0) + (button?.width ?? 0)).toBeLessThanOrEqual(
      (await panel.boundingBox())?.x ?? 0,
    );
  }).toPass();
  await add.click({ trial: true });
});

test('back from the assistant page returns to the page it opened from, with the panel open', async ({
  page,
}) => {
  const panel = await openAssistant(page, '/contacts/customers');

  await panel.getByRole('button', { name: 'Open as a page' }).click();
  await expect(page).toHaveURL(/\/assistant$/);
  await expect(panel).toBeHidden();

  await page.getByRole('button', { name: 'Back' }).click();
  await expect(page).toHaveURL(/\/contacts\/customers$/);
  await expect(panel).toBeVisible();
});
