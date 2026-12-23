import { ASSISTANT_TEXT_MAX } from '@erxes/core-contract';
import type { Locator, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openPicker } from './picker';
import { ask, connectFakeModel, openAssistant } from './assistantPanel';
import { expect, expectAccessible, test, unique } from './fixtures';

test.beforeEach(connectFakeModel);

const startsWithZip = async (file: { path: () => Promise<string> }) =>
  readFileSync(await file.path())
    .subarray(0, 2)
    .toString();

const download = async (page: Page, card: Locator, item: string) => {
  await card.getByRole('button', { name: 'Download' }).click();

  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: item }).click(),
  ]);

  return file;
};

test('a member attaches a file, the reply reads it, and its card stays after a reload', async ({
  page,
}) => {
  const name = `orders-${unique()}.csv`;
  const panel = await openAssistant(page);

  await panel.locator('input[type="file"]').setInputFiles({
    name,
    mimeType: 'text/csv',
    buffer: Buffer.from('City,Orders\nDarkhan,41\nErdenet,17\n'),
  });

  const tray = panel.getByRole('list', { name: 'To send' });

  await expect(tray.getByText('CSV · 34 B')).toBeVisible();
  await expectAccessible(page);

  await ask(panel, 'What is in the file I attached?');
  await expect(panel.getByText(/Its first line is: City,Orders\./)).toBeVisible();

  const card = panel.getByRole('link', { name: new RegExp(name) });

  await expect(card).toHaveAttribute('href', /^\/core\/v1\/files\/[\w-]+\/download$/);
  await expect(tray).toBeHidden();
  await expectAccessible(page);

  await page.reload();
  await expect(panel.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expect(panel.getByText(/Its first line is: City,Orders\./)).toBeVisible();
});

test('a file dropped anywhere on the chat is attached, and a failed upload is tried again', async ({
  page,
}) => {
  const name = `leads-${unique()}.csv`;
  const panel = await openAssistant(page);

  await ask(panel, 'Write the meeting notes for the weekly sales meeting');

  const notes = panel.getByRole('region', { name: 'Weekly sales meeting' });

  await expect(notes).toBeVisible();

  const dataTransfer = await page.evaluateHandle((fileName) => {
    const data = new DataTransfer();

    data.items.add(new File(['City,Orders\nDarkhan,41\n'], fileName, { type: 'text/csv' }));

    return data;
  }, name);

  await page.route('**/core/v1/files/**', (route) =>
    route.request().method() === 'GET' ? route.continue() : route.abort('connectionreset'),
  );
  await notes.dispatchEvent('dragover', { dataTransfer });
  await expect(panel.getByText('Drop files to attach them')).toBeVisible();
  await notes.dispatchEvent('drop', { dataTransfer });

  const tray = panel.getByRole('list', { name: 'To send' });
  const retry = tray.getByRole('button', { name: `Try ${name} again` });

  await expect(retry).toBeVisible();
  await expectAccessible(page);

  await page.unroute('**/core/v1/files/**');
  await retry.click();
  await expect(tray.getByText('CSV · 23 B')).toBeVisible();
  await expect(retry).toBeHidden();

  await ask(panel, 'What is in the file I attached?');
  await expect(panel.getByText(/Its first line is: City,Orders\./)).toBeVisible();
});

test('a long paste becomes a text file the reply reads, and the message box stays empty', async ({
  page,
}) => {
  const panel = await openAssistant(page);
  const composer = panel.getByRole('textbox', { name: 'Message' });
  const line = `Order ${unique()} shipped to Darkhan\n`;

  await composer.evaluate(
    (box, text) => {
      const clipboardData = new DataTransfer();

      clipboardData.setData('text/plain', text);
      box.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
    },
    line.repeat(Math.ceil(ASSISTANT_TEXT_MAX / line.length) + 1),
  );

  const tray = panel.getByRole('list', { name: 'To send' });

  await expect(tray.getByText('Pasted text.txt')).toBeVisible();
  await expect(tray.getByText(/^TXT · \d+ KB$/)).toBeVisible();
  await expect(composer).toHaveValue('');

  await ask(panel, 'What is in the file I attached?');
  await expect(
    panel.getByText(`I read Pasted text.txt. Its first line is: ${line.trim()}.`),
  ).toBeVisible();
});

test('a member selects part of the page and the reply knows what and where it is', async ({
  page,
  api,
}) => {
  const lastName = `Selected-${unique()}`;
  const customer = await api.customers.create({ firstName: 'Saraa', lastName });
  const panel = await openAssistant(page, `/contacts/customers/${customer.id}`);

  const { tab, bar } = await openPicker(page, panel);

  await expect(tab.locator('#assistant-panel')).toBeHidden();
  await tab.locator('main').getByText(`Saraa ${lastName}`).first().click();
  await expect(bar.getByText('1 / 3')).toBeVisible();
  await expectAccessible(tab);
  await Promise.all([tab.waitForEvent('close'), bar.getByRole('button', { name: 'Done' }).click()]);

  const tray = panel.getByRole('list', { name: 'To send' });

  await expect(tray.getByText('Page selection')).toBeVisible();
  await expect(tray.locator('img')).toBeVisible();
  await expectAccessible(page);

  await ask(panel, 'Explain what I selected');
  await expect(panel.getByText(`/contacts/customers/${customer.id}`)).toBeVisible();
  await expect(panel.getByRole('link', { name: /Page selection/ })).toHaveAttribute(
    'href',
    /^\/core\/v1\/files\/[\w-]+\/download$/,
  );
  await expectAccessible(page);
});

test('a member reads a report as a card, shares it with a visitor and downloads it', async ({
  page,
  browser,
  colorScheme,
}) => {
  const panel = await openAssistant(page);

  await ask(panel, 'Make a sales report for September');

  const report = panel.getByRole('region', { name: 'September sales report' });

  await expect(panel.getByText('September sales report is ready.')).toBeVisible();
  await expect(report.locator('iframe').contentFrame().getByText('₮288.6K')).toBeVisible();
  await expectAccessible(page);

  await report.getByRole('button', { name: 'Open' }).click();

  const full = page.getByRole('dialog', { name: 'September sales report' });
  const sheet = full.locator('iframe').contentFrame();

  await expect(sheet.getByText('Darkhan grew fastest at +14%.')).toBeVisible();
  await expect(
    sheet.getByRole('img', { name: /^Weekly revenue\. Revenue: Week 1 ₮24,100,000/ }),
  ).toBeVisible();
  await expect(sheet.getByRole('row', { name: 'Darkhan 73 ₮21.1M +14%' })).toBeVisible();
  await expectAccessible(page);

  await full.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: 'Publish', exact: true }).click();

  const link = await page.getByRole('textbox', { name: 'Report link' }).inputValue();

  // A visitor who is not signed in. The page forbids every script, so this browser sets its
  // policy aside to let axe in.
  const visitor = await browser.newContext({ bypassCSP: true, colorScheme });
  const published = await visitor.newPage();

  await published.goto(link);
  await expect(published.getByRole('heading', { name: 'September sales report' })).toBeVisible();
  await expect(published.getByText('Darkhan grew fastest at +14%.')).toBeVisible();
  await expect(published.getByRole('img', { name: /^Revenue by city\./ })).toBeVisible();
  await expect(published.getByRole('row', { name: 'Total 412 ₮118.9M +8%' })).toBeVisible();

  // Every week has a bar a reader can see, wider than a hairline.
  const bars = published.getByRole('img', { name: /^Orders by week\./ }).locator('.bar');

  const widths = await bars.evaluateAll((drawn) =>
    drawn.map((bar) => bar.getBoundingClientRect().width),
  );

  expect(widths).toHaveLength(4);
  expect(Math.min(...widths)).toBeGreaterThan(8);

  // The total row is set apart and its gain is still green, like the rows above it.
  const colourOf = (change: string) =>
    published
      .getByRole('cell', { name: change, exact: true })
      .evaluate((cell) => getComputedStyle(cell).color);

  expect(await colourOf('+8%')).toBe(await colourOf('+14%'));
  await expectAccessible(published);
  await visitor.close();

  await page.getByRole('button', { name: 'Unpublish' }).click();
  await expect(page.getByRole('button', { name: 'Publish', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(full.getByRole('button', { name: 'Share' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(full).toBeHidden();

  const html = await download(page, report, 'HTML file');

  expect(html.suggestedFilename()).toBe('September-sales-report.html');
});

test('a member gets a table and a document as cards and downloads them', async ({ page }) => {
  const panel = await openAssistant(page);

  await ask(panel, 'Export orders by city as a spreadsheet');

  const table = panel.getByRole('region', { name: 'Orders by city' });

  await expect(table.getByText('Table · 3 rows')).toBeVisible();
  await expect(table.getByRole('cell', { name: 'Darkhan' })).toBeVisible();
  await expectAccessible(page);

  const workbook = await download(page, table, 'Excel workbook (.xlsx)');

  expect(workbook.suggestedFilename()).toBe('Orders-by-city.xlsx');
  expect(await startsWithZip(workbook)).toBe('PK');

  const csv = await download(page, table, 'CSV file');

  expect(readFileSync(await csv.path(), 'utf8')).toContain('Darkhan,73,21100000');

  await ask(panel, 'Write the meeting notes for the weekly sales meeting');

  const notes = panel.getByRole('region', { name: 'Weekly sales meeting' });

  await expect(notes.getByRole('heading', { name: 'Decisions' })).toBeVisible();
  await expectAccessible(page);

  const word = await download(page, notes, 'Word document (.docx)');

  expect(word.suggestedFilename()).toBe('Weekly-sales-meeting.docx');
  expect(await startsWithZip(word)).toBe('PK');
});
