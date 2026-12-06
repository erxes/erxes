import { ASSISTANT_TEXT_MAX } from '@erxes/core-contract';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { chat, resultsOf } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0073';

const ACCOUNTS = 3000;

const rowsOf = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ code: `A${index}`, name: `Данс ${index}` }));

const CHART = Buffer.from(
  JSON.stringify({
    order: ['accounts', 'vatRows'],
    accounts: { note: 'Chart of accounts', rows: rowsOf(ACCOUNTS) },
    vatRows: { note: 'VAT report rows', rows: rowsOf(110) },
  }),
);

const PROGRAM_TIMEOUT_MS = 25_000;

describe('assistant with a file too long to show', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const upload = async (as: typeof t.owner, name: string) => {
    const started = await as().files.createUpload({
      name,
      contentType: 'application/json',
      size: CHART.length,
    });

    const put = await fetch(t.url(started.upload.url), {
      method: 'PUT',
      headers: started.upload.headers,
      body: CHART,
    });

    expect(put.status).toBe(204);

    return as().files.complete({ id: started.file.id });
  };

  const ask = (file: { id: string; name: string; contentType: string; size: number }) =>
    chat(
      t.owner(),
      {
        model: 'kimi-k3',
        message: {
          parts: [
            { type: 'text', text: 'Insert this' },
            { type: 'data-files', data: { files: [file] } },
          ],
        },
      },
      undefined,
      PROGRAM_TIMEOUT_MS,
    );

  const lastUserText = () =>
    JSON.stringify(
      model
        .chats()
        .at(-1)
        ?.messages.findLast((row) => row.role === 'user'),
    );

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(() => model.close());

  it('shows a long JSON file as its outline, with every section, its size and the file id', async () => {
    model.script(() => ({ text: 'Outlined.' }));

    const file = await upload(t.owner, 'records.json');

    await ask(file);

    const text = lastUserText();

    expect(text.length).toBeLessThan(ASSISTANT_TEXT_MAX);
    expect(text).toContain(file.id);
    expect(text).toMatch(/order.*accounts.*vatRows.*accounts.*vatRows/s);
    expect(text).not.toContain('… 1 more');
    expect(text).toContain(`… ${ACCOUNTS - 1} more`);
    expect(text).toContain('… 109 more');
    expect(text).toMatch(/outline/i);
  });

  it("reads the whole of the member's attached file in runCode, and refuses another member's", async () => {
    const own = await upload(t.owner, 'records.json');
    const theirs = await upload(t.member, 'theirs.json');

    await t.owner().assistant.updateSettings({ codeMode: true });
    model.script(
      inSteps(
        {
          tool: 'runCode',
          input: {
            code: `
              const file = await readFile('${own.id}');
              const other = await readFile('${theirs.id}');
              const { accounts, vatRows } = JSON.parse(file.text);
              return { accounts: accounts.rows.length, last: accounts.rows.at(-1).code, vat: vatRows.rows.length, truncated: file.truncated, other: other.code };
            `,
          },
        },
        { text: 'Inserted.' },
      ),
    );

    await ask(own);

    const result = model.lastToolResult();

    expect(result).toContain(`"accounts":${ACCOUNTS}`);
    expect(result).toContain(`"last":"A${ACCOUNTS - 1}"`);
    expect(result).toContain('"vat":110');
    expect(result).toContain('"truncated":false');
    expect(result).toContain('"other":"FILE_UNAVAILABLE"');
  });

  it('reads a part of a long file with the readFile tool even with code mode off', async () => {
    const own = await upload(t.owner, 'records.json');
    const theirs = await upload(t.member, 'theirs.json');

    await t.owner().assistant.updateSettings({ codeMode: false });
    model.script(
      inSteps(
        { tool: 'readFile', input: { id: own.id, offset: 100, limit: 50 } },
        { tool: 'readFile', input: { id: theirs.id } },
        { text: 'Read.' },
      ),
    );

    const { view } = await ask(own);
    const text = CHART.toString();

    expect(resultsOf(view, 'readFile')).toEqual([
      {
        name: 'records.json',
        text: text.slice(100, 150),
        offset: 100,
        total: text.length,
        more: true,
      },
      expect.objectContaining({ ok: false, code: 'FILE_UNAVAILABLE' }),
    ]);

    await t.owner().assistant.updateSettings({ codeMode: true });
  });

  it("refuses readFile to an API key whose access doesn't open files, and reads for one that does", async () => {
    const own = await upload(t.owner, 'chart.json');

    await t.owner().assistant.updateSettings({ codeMode: true });

    const execute = async (areas: Record<string, 'read'>) => {
      const { key } = await t
        .owner()
        .apiKeys.create({ name: 'Program key', kind: 'regular', areas, lifetimeDays: null });

      const answer = await fetch(t.url('/core/v1/mcp'), {
        method: 'POST',
        headers: {
          authorization: `Bearer ${key}`,
          accept: 'application/json, text/event-stream',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: 'execute',
            arguments: {
              code: `const file = await readFile('${own.id}'); return file.code ?? file.text.length;`,
            },
          },
        }),
      });

      return answer.text();
    };

    expect(await execute({ contacts: 'read' })).toContain('DENIED');
    expect(await execute({ files: 'read' })).toContain(String(CHART.toString().length));
  });
});
