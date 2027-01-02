import { connectFakeModel } from './assistantPanel';
import { hire } from './employee';
import { expect, expectAccessible, test, unique } from './fixtures';

test.beforeEach(connectFakeModel);

test('an AI employee answers as a teammate does, beside its files and memory', async ({
  page,
  api,
}) => {
  const name = `Sara${unique()}`;
  const { id } = await hire(api, name);
  const main = page.getByRole('main');
  const composer = main.getByRole('textbox', { name: `Message ${name}` });

  await page.goto(`/ai-team/${id}`);
  await composer.fill('Who are our top customers?');
  await composer.press('Enter');

  const answer = main.locator('[id^="message-"]').filter({ hasText: 'by won deal value' });

  await expect(answer).toBeVisible();
  await expect(main.getByRole('button', { name: 'Stop', exact: true })).toBeHidden();
  await expect(main.getByText(/^Worked for/)).toBeHidden();
  await expect(main.getByRole('link', { name: `${name} Working` })).toBeHidden({ timeout: 2000 });
  await expectAccessible(page);

  await main.getByRole('button', { name: 'Side panel' }).click();

  const tabs = main.getByRole('list', { name: 'Open in the side panel' });

  await expect(tabs.getByRole('button', { name: 'Files', exact: true })).toBeVisible();
  await main.getByRole('button', { name: 'Add a panel' }).click();
  await page.getByRole('menuitem', { name: 'Memory' }).click();
  await expect(main.getByText('Remember facts across conversations')).toBeVisible();
  await expect(composer).toBeVisible();
  await expectAccessible(page);

  // What arrives while the member looks on is not new.
  await page.reload();
  await expect(answer).toBeVisible();
  await composer.fill('Hello there');
  await composer.press('Enter');
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
  await expect(main.getByText('New', { exact: true })).toBeHidden();
});

test('a hire asks what to do first, then does it every weekday', async ({ page, api }) => {
  const name = `Sara${unique()}`;
  const main = page.getByRole('main');

  await page.goto('/ai-team/new');
  await main.getByRole('textbox', { name: 'Name' }).fill(name);
  await expectAccessible(page);
  await main.getByRole('button', { name: 'Hire', exact: true }).click();

  const pick = main.getByRole('button', { name: 'Find customers without an owner' });
  const composer = main.getByRole('textbox', { name: `Message ${name}` });

  await expect(main.getByText('What should I do first?')).toBeVisible();
  await expect(pick).toBeVisible();
  await expect(composer).toBeFocused();
  await expectAccessible(page);
  await composer.fill('Who are our top customers?');
  await composer.press('Enter');
  await expect(pick).toBeHidden();

  await expect(main.getByText('by won deal value')).toBeVisible();
  await expect(main.getByText('Do this every weekday at 9:00?')).toBeVisible();
  await expectAccessible(page);
  await main.getByRole('button', { name: 'Yes, every weekday' }).click();
  await expect(main.getByText(`${name} now does this by itself`)).toBeVisible();

  await main.getByRole('link', { name: 'Change when' }).click();
  await expect(main.getByText('Who are our top customers?').first()).toBeVisible();

  const made = (await api.automations.list({})).data.find(
    (row) => row.name === 'Who are our top customers?' && row.status === 'active',
  );

  expect(made?.definition.trigger).toMatchObject({ kind: 'schedule', at: '09:00' });
});

test('a member stops an AI employee and writes on', async ({ page, api }) => {
  const name = `Sara${unique()}`;
  const { id } = await hire(api, name);
  const main = page.getByRole('main');
  const composer = main.getByRole('textbox', { name: `Message ${name}` });
  const stop = main.getByRole('button', { name: 'Stop', exact: true });

  await page.goto(`/ai-team/${id}`);
  await composer.fill('Check the launch list');
  await composer.press('Enter');

  await expect(main.getByRole('link', { name: `${name} Working` })).toBeVisible();
  await expectAccessible(page);
  await stop.click();
  await expect(stop).toBeHidden();

  await composer.fill('Hello there');
  await composer.press('Enter');
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
  await expect(main.getByText('The launch list is checked')).toBeHidden();
});
