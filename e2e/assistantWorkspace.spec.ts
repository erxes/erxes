import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { scannedPdf } from '../apps/api/src/__tests__/scannedPdf';
import { ask, connectFakeModel, openAssistant } from './assistantPanel';
import { type coreClient, expect, expectAccessible, test, unique } from './fixtures';

test.beforeEach(connectFakeModel);

const DOWNLOAD = /^\/core\/v1\/files\/[\w-]+\/download$/;

test('the assistant saves Excel, CSV and Word files in a chat, reads them back later, and deleting the chat removes them', async ({
  page,
}) => {
  const panel = await openAssistant(page);

  await ask(panel, 'Save the city orders as Excel, CSV and Word');
  await expect(panel.getByText('Saved 3 files:')).toBeVisible();

  await expect(panel.getByRole('button', { name: 'cities.csv' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'cities.docx' })).toBeVisible();
  await expectAccessible(page);

  const [workbook, asked] = await Promise.all([
    page.waitForEvent('download'),
    page.context().waitForEvent('request', (sent) => DOWNLOAD.test(new URL(sent.url()).pathname)),
    panel.getByRole('button', { name: 'cities.xlsx' }).click(),
  ]);

  const path = new URL(asked.url()).pathname;

  expect(workbook.suggestedFilename()).toBe('cities.xlsx');
  expect(
    readFileSync(await workbook.path())
      .subarray(0, 2)
      .toString(),
  ).toBe('PK');

  await ask(panel, 'Read the saved orders back');
  await expect(
    panel.getByText(
      'The workspace keeps 3 files. The workbook starts with Ulaanbaatar with 292 orders; the CSV has 3 rows.',
    ),
  ).toBeVisible();

  await panel
    .getByRole('button', { name: /^Worked for / })
    .last()
    .click();
  await expect(panel.getByText('Listed workspace files')).toBeVisible();
  await expect(panel.getByText('Read the saved orders', { exact: true })).toBeVisible();
  await expectAccessible(page);

  await page.reload();
  await expect(panel.getByText('Saved 3 files:')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'cities.xlsx' })).toBeVisible();
  expect((await page.request.get(path)).status()).toBe(200);

  await panel.getByRole('button', { name: 'Conversation actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(panel.getByRole('heading', { name: 'How can I help?' })).toBeVisible();
  expect((await page.request.get(path)).status()).toBe(404);
});

test('a scanned PDF reaches the model as page images, and reading it returns the transcript', async ({
  page,
}) => {
  const name = `invoice-${unique()}.pdf`;
  const panel = await openAssistant(page);

  await panel
    .locator('input[type="file"]')
    .setInputFiles({ name, mimeType: 'application/pdf', buffer: scannedPdf(2) });
  await expect(panel.getByRole('list', { name: 'To send' }).getByText(/^PDF · /)).toBeVisible();

  await ask(panel, 'What does the scan say?');
  await expect(
    panel.getByText('I see 2 page images. The scan starts with: INVOICE No. 4471.'),
  ).toBeVisible();
  await expectAccessible(page);

  await page.reload();
  await expect(panel.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expect(panel.getByText(/The scan starts with: INVOICE No\. 4471\./)).toBeVisible();
});

const openEmployee = async (page: Page, api: ReturnType<typeof coreClient>) => {
  const { id } = await api.agents.create({
    name: `Contact keeper ${unique()}`,
    instructions: 'Keep the customer list complete.',
    inTeam: true,
    access: { areas: { contacts: 'write', files: 'read' } },
  });

  await page.goto(`/ai-team/${id}`);

  return page.getByRole('main');
};

test("an employee's delegated task cannot change records, saves its findings in the chat and names itself in the steps", async ({
  page,
  api,
}) => {
  const name = `Refused ${unique()}`;
  const panel = await openEmployee(page, api);

  await ask(panel, `Have a subagent look up customers and try to add ${name}`);
  await expect(
    panel.getByText(
      'The subagent says: The write was refused (CHANGES_DATA). Saved research/customers.json. Files: research/customers.json.',
    ),
  ).toBeVisible();
  await expect(panel.getByRole('button', { name: 'research/customers.json' })).toBeVisible();

  await panel.getByRole('button', { name: /^Worked for / }).click();
  await expect(panel.getByText('Look up customers', { exact: true })).toBeVisible();
  await expectAccessible(page);

  expect((await api.customers.list({ search: name })).data).toEqual([]);
});

test("an employee's delegated task that may change records adds the customer", async ({
  page,
  api,
}) => {
  const name = `Delegated ${unique()}`;
  const panel = await openEmployee(page, api);

  await ask(panel, `Have a subagent add a customer named ${name}`);
  await expect(panel.getByText(`The subagent says: Added ${name} as a customer.`)).toBeVisible();
  expect((await api.customers.list({ search: name })).data).toHaveLength(1);
});
