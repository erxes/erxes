import { connectFakeModel } from './assistantPanel';
import { hire } from './employee';
import { expect, expectAccessible, test, unique } from './fixtures';

test.beforeEach(connectFakeModel);

test('an AI employee shows its steps in its chat, beside its files and memory', async ({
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
  await answer.getByRole('button', { name: /^Worked for/ }).click();
  await expect(answer.getByText('Looked up how to do it')).toBeVisible();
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

test('a hire starts with a first job, then does it every weekday', async ({ page, api }) => {
  const name = `Sara${unique()}`;
  const main = page.getByRole('main');

  await page.goto('/ai-team/new');
  await main.getByRole('textbox', { name: 'Name' }).fill(name);
  await main.getByRole('textbox', { name: 'First job' }).fill('Who are our top customers?');
  await expectAccessible(page);
  await main.getByRole('button', { name: 'Hire', exact: true }).click();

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

  const asked = main.locator('[id^="message-"]').filter({ hasText: 'Check the launch list' });

  await expect(asked.getByRole('button', { name: /step|Worked for/ })).toBeVisible();

  await composer.fill('Hello there');
  await composer.press('Enter');
  await expect(main.getByText('Hello! How can I help?')).toBeVisible();
  await expect(main.getByText('The launch list is checked')).toBeHidden();
});
