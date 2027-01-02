import { connectFakeModel, openAssistant, openChats } from './assistantPanel';
import { expect, expectAccessible, test } from './fixtures';

test('an admin picks the default model, and the assistant starts on it', async ({ page, api }) => {
  await connectFakeModel({ api });
  await page.goto('/settings');
  await page.getByRole('complementary').getByRole('link', { name: 'Model', exact: true }).click();

  await expect(page).toHaveURL(/\/settings\/assistant-model$/);
  await expectAccessible(page);

  const picker = page.getByRole('button', { name: 'Default model' });

  await picker.click();
  await page.getByRole('option', { name: 'Kimi K3' }).click();
  await expect(page.getByText('Default model saved')).toBeVisible();
  await expect(picker).toHaveText('Kimi Moonshot API · Kimi K3');
  await expect.poll(async () => (await api.assistant.settings()).defaultModel).toBe('kimi-k3');

  const panel = await openAssistant(page, '/settings/assistant-model');

  await expect(
    panel.getByRole('button', { name: 'Model: Kimi Moonshot API · Kimi K3' }),
  ).toBeVisible();

  await picker.click();
  await page.getByRole('option', { name: 'Automatic' }).click();
  await expect(picker).toHaveText('Automatic');
  await expect.poll(async () => (await api.assistant.settings()).defaultProvider).toBeNull();
});

test('an admin turns on calculating over many records from the model page', async ({
  page,
  api,
}) => {
  await page.goto('/settings/assistant-model');

  const toggle = page.getByRole('switch', { name: 'Calculate over many records' });

  await expect(toggle).toBeVisible();
  await expectAccessible(page);

  if (!(await toggle.isChecked())) await toggle.click();

  await expect(toggle).toBeChecked();
  await expect.poll(async () => (await api.assistant.settings()).codeMode).toBe(true);
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Calculate over many records' })).toBeChecked();
});

test('Assistant settings opens the model page for an admin', async ({ page }) => {
  await page.goto('/assistant');

  const chats = await openChats(page);

  await chats.getByRole('link', { name: 'Assistant settings' }).click();

  await expect(page).toHaveURL(/\/settings\/assistant-model$/);
  await expect(
    page.getByRole('complementary').getByRole('link', { name: 'Model', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
});

test('a member picks how the assistant looks, and it looks that way in the panel', async ({
  page,
}) => {
  await page.goto('/settings');
  await page.getByRole('link', { name: 'Assistant look' }).click();

  await expect(page).toHaveURL(/\/settings\/assistant-look$/);
  const sidebar = page.getByRole('complementary');

  await expect(sidebar.getByRole('link', { name: 'Assistant look' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(sidebar.getByRole('link', { name: 'Model', exact: true })).not.toHaveAttribute(
    'aria-current',
  );
  await expect(page.getByRole('img', { name: 'Preview' })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Cloud', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cloud', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Teal', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Teal', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Curious', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Curious', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await page.reload();

  for (const name of ['Cloud', 'Teal', 'Curious']) {
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  }

  await expectAccessible(page);

  const panel = await openAssistant(page);

  const avatar = panel.getByRole('img', { name: 'Assistant' });

  await expect(avatar).toBeVisible();
  await expect(avatar.locator('[stop-color="#2fbfa0"]')).toHaveCount(1);
});
