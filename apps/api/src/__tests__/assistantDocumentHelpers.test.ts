import { strToU8, zipSync } from 'fflate';
import readXlsxFile from 'read-excel-file/node';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { readFileBytes } from '~/modules/files/files.service';
import { chat, resultsOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0092';

const PROGRAM_TIMEOUT_MS = 25_000;

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const MB = 1024 * 1024;

/** A workbook whose one sheet is `sheet` bytes of zeros, so it packs to about a thousandth. */
const packedSheet = (sheet: number) =>
  Buffer.from(
    zipSync({
      'xl/workbook.xml': strToU8('<workbook/>'),
      'xl/worksheets/sheet1.xml': new Uint8Array(sheet),
    }),
  );

/** The same file with the sheet's unpacked size, in both of its headers, set to `claimed`. */
const claiming = (file: Buffer, claimed: number) => {
  const lying = Buffer.from(file);
  const local = lying.lastIndexOf(Buffer.from('PK\u0003\u0004'));
  const central = lying.lastIndexOf(Buffer.from('PK\u0001\u0002'));

  lying.writeUInt32LE(claimed, local + 22);
  lying.writeUInt32LE(claimed, central + 24);

  return lying;
};

describe('assistant runCode document helpers', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    await t.owner().assistant.updateSettings({ codeMode: true });
  });

  afterAll(() => model.close());

  const upload = async (name: string, body: Buffer) => {
    const started = await t
      .owner()
      .files.createUpload({ name, contentType: XLSX_MIME, size: body.length });

    await fetch(t.url(started.upload.url), {
      method: 'PUT',
      headers: started.upload.headers,
      body: new Uint8Array(body),
    });

    return (await t.owner().files.complete({ id: started.file.id })).id;
  };

  const run = async (code: string) => {
    model.script(inSteps({ tool: 'runCode', input: { code } }, { text: 'Done.' }));
    await chat(
      t.owner(),
      { model: 'kimi-k3', message: userMessage('Run') },
      undefined,
      PROGRAM_TIMEOUT_MS,
    );

    return z
      .object({ ok: z.literal(true), result: z.unknown() })
      .parse(JSON.parse(model.lastToolResult())).result;
  };

  it('refuses a spreadsheet that unpacks past the limit, whatever size its headers claim', async () => {
    const bomb = packedSheet(40 * MB);

    expect(bomb.length).toBeLessThan(MB);

    const honest = await upload('bomb.xlsx', bomb);
    const understated = await upload('small-claim.xlsx', claiming(bomb, 1_000));
    const overstated = await upload('huge-claim.xlsx', claiming(packedSheet(1_000), 0xf0000000));

    const codes = await run(`
      const codes = [];
      for (const fileId of ${JSON.stringify([honest, understated, overstated])}) {
        codes.push((await documents.readXlsx({ fileId })).code);
      }
      return codes;
    `);

    expect(codes).toEqual(['FILE_TOO_LARGE', 'DOCUMENT_FAILED', 'FILE_TOO_LARGE']);
  });

  it('answers a wrong sheet, cell or argument with a refusal the program can read', async () => {
    const answers = await run(`
      await documents.writeXlsx('one.xlsx', { sheets: [{ name: 'Only', rows: [[1]] }] });
      return [
        await documents.readXlsx({ path: 'one.xlsx' }, { sheet: 'Other' }),
        await documents.writeXlsx('bad.xlsx', {
          sheets: [{ rows: [[{ value: 'soon', type: 'date' }]] }],
        }),
        await documents.writeCsv('bad.csv', { rows: 'none' }),
        await documents.parseCsv({}),
      ];
    `);

    expect(answers).toEqual([
      { ok: false, code: 'SHEET_NOT_FOUND', message: 'No such sheet; the file has: Only' },
      { ok: false, code: 'INVALID_INPUT', message: 'Invalid date value: soon' },
      expect.objectContaining({ ok: false, code: 'INVALID_INPUT' }),
      expect.objectContaining({ ok: false, code: 'INVALID_INPUT' }),
    ]);
  });

  it('creates and reads real Excel, CSV (defused + BOM), and Word files in the workspace', async () => {
    const code = `
      const xlsx = await documents.writeXlsx('reports/q4.xlsx', {
        summary: 'Q4 summary',
        sheets: [
          {
            name: 'Revenue',
            headers: ['City', 'Amount', 'ClosedAt'],
            rows: [
              ['Ulaanbaatar', 1500, { value: '2026-12-01T00:00:00.000Z', type: 'date' }],
              ['Darkhan', 700, { value: '2026-12-02T00:00:00.000Z', type: 'date' }],
              ['Total', { value: '=SUM(B2:B3)', type: 'formula', bold: true }, null],
            ],
            columns: [{ width: 20 }, { width: 14 }, { width: 16 }],
          },
          {
            name: 'Notes',
            headers: ['Item'],
            rows: [['All figures verified']],
          },
        ],
      });
      const xlsxReadPath = await documents.readXlsx({ path: 'reports/q4.xlsx' }, { sheet: 'Revenue' });
      const xlsxReadId = await documents.readXlsx({ fileId: xlsx.fileId }, { sheet: 2 });
      const csv = await documents.writeCsv('reports/safe.csv', {
        headers: ['Name', 'Formula'],
        rows: [['Nomin', '=cmd|calc']],
      });
      const csvParsed = await documents.parseCsv({ path: 'reports/safe.csv' });
      const docx = await documents.writeDocx('reports/memo.docx', {
        markdown: '# Тайлан\\n\\nБаталгаа 12 сар.\\n\\n| City | Value |\\n| --- | --- |\\n| Darkhan | 41 |',
      });
      return {
        xlsxFileId: xlsx.fileId,
        downloadPath: xlsx.downloadPath,
        revenueRows: xlsxReadPath.sheets[0].rows.length,
        notesCell: xlsxReadId.sheets[0].rows[1][0],
        csvFileId: csv.fileId,
        csvParsedRow: csvParsed.rows[0],
        docxFileId: docx.fileId,
      };
    `;

    model.script(inSteps({ tool: 'runCode', input: { code } }, { text: 'Done.' }));

    const out = await chat(
      t.owner(),
      { model: 'kimi-k3', message: userMessage('Build files') },
      undefined,
      PROGRAM_TIMEOUT_MS,
    );

    const data = z
      .object({
        ok: z.literal(true),
        result: z.object({
          xlsxFileId: z.string(),
          downloadPath: z.string(),
          revenueRows: z.number(),
          notesCell: z.string(),
          csvFileId: z.string(),
          csvParsedRow: z.object({ Name: z.string(), Formula: z.string() }),
          docxFileId: z.string(),
        }),
      })
      .parse(JSON.parse(model.lastToolResult())).result;

    expect(data.revenueRows).toBe(4);
    expect(data.notesCell).toBe('All figures verified');
    expect(data.csvParsedRow).toEqual({ Name: 'Nomin', Formula: "'=cmd|calc" });

    const token = await t.token();

    const download = await fetch(t.url(data.downloadPath), {
      headers: { authorization: `Bearer ${token}` },
    });

    expect(download.status).toBe(200);

    const parsedXlsx = await readXlsxFile(Buffer.from(await download.arrayBuffer()));

    expect(parsedXlsx.map((sheet) => sheet.sheet)).toEqual(['Revenue', 'Notes']);

    const csvBytes = (await readFileBytes(t.ids.org, data.csvFileId)).body;

    expect(csvBytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true);
    expect(csvBytes.toString('utf8')).toContain("'=cmd|calc");

    model.script(
      inSteps({ tool: 'readFile', input: { path: 'reports/memo.docx' } }, { text: 'Read memo.' }),
    );

    const readMemo = await chat(t.owner(), {
      threadId: out.threadId,
      model: 'kimi-k3',
      message: userMessage('Read memo'),
    });

    expect(JSON.stringify(resultsOf(readMemo.view, 'readFile'))).toContain('Баталгаа 12 сар.');
  });
});
