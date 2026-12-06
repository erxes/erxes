import { customers } from '@erxes/core-db';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { chat, resultsOf, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { connectProvider, fakeModel, lastToolResult, type Script } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0074';

const CUSTOMERS = 100;

const PROGRAM_TIMEOUT_MS = 25_000;

const Kept = z.object({ truncated: z.literal(true), fileId: z.string(), outline: z.string() });

const list = { procedure: 'customers.list', input: { limit: CUSTOMERS }, title: 'List' };

const keptFile = (text: string | null) => Kept.parse(JSON.parse(text ?? 'null')).fileId;

const readsKeptFile: Script = (request) => {
  const answers = request.messages.filter((message) => message.role === 'tool').length;

  if (answers === 0) return { tool: 'callApi', input: list };

  if (answers === 1) {
    const id = keptFile(lastToolResult(request));

    return {
      tool: 'runCode',
      input: {
        code: `
          const kept = JSON.parse((await readFile('${id}')).text);
          const fresh = await callApi('customers.list', { limit: ${CUSTOMERS} });
          return { kept: kept.data.length, fresh: fresh.result.data.length, cut: fresh.truncated ?? false };
        `,
      },
    };
  }

  return { text: 'Done.' };
};

describe('assistant with a tool result too long to show', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    await t.owner().assistant.updateSettings({ codeMode: true });
    await adminDb()
      .insert(customers)
      .values(
        Array.from({ length: CUSTOMERS }, (_, index) => ({
          id: `longresult${String(index).padStart(7, '0')}`,
          orgId: t.ids.org,
          firstName: `Customer ${index}`,
          description: 'A long note about this customer. '.repeat(20),
        })),
      );
  });

  afterAll(() => model.close());

  it('keeps a long callApi result whole as a file, shows its outline, and programs read it and get results uncut', async () => {
    model.script(readsKeptFile);

    const { view } = await chat(
      t.owner(),
      { model: 'kimi-k3', message: userMessage('List every customer') },
      undefined,
      PROGRAM_TIMEOUT_MS,
    );

    const [kept] = resultsOf(view, 'callApi');
    const shown = Kept.parse(kept);

    expect(kept).not.toHaveProperty('result');
    expect(shown.outline).toContain(`… ${CUSTOMERS - 1} more`);
    expect(JSON.stringify(kept).length).toBeLessThan(15_000);

    const [computed] = resultsOf(view, 'runCode');

    expect(computed).toMatchObject({
      ok: true,
      result: { kept: CUSTOMERS, fresh: CUSTOMERS, cut: false },
    });
  });

  it("keeps the file to the member: another member's program can't read it", async () => {
    model.script(readsKeptFile);

    const { view } = await chat(
      t.owner(),
      { model: 'kimi-k3', message: userMessage('List every customer again') },
      undefined,
      PROGRAM_TIMEOUT_MS,
    );

    const [kept] = resultsOf(view, 'callApi');
    const id = Kept.parse(kept).fileId;

    model.script((request) =>
      request.messages.some((message) => message.role === 'tool')
        ? { text: 'Done.' }
        : {
            tool: 'runCode',
            input: { code: `return (await readFile('${id}')).code;` },
          },
    );

    const other = await chat(
      t.member(),
      { model: 'kimi-k3', message: userMessage('Read it') },
      undefined,
      PROGRAM_TIMEOUT_MS,
    );

    expect(resultsOf(other.view, 'runCode')).toEqual([{ ok: true, result: 'FILE_UNAVAILABLE' }]);
  });
});
