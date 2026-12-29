import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { chat, follow, resultsOf, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0011';

/** Longer than a program may run, so a run that hits the time limit still settles. */
const PROGRAM_TIMEOUT_MS = 25_000;

const MANY_CALLS = `
  let found = 0;
  const codes = new Set();
  for (let i = 0; i < 60; i += 1) {
    const answer = await searchApi('customer tags', 1);
    if (answer.procedures) found += 1;
    else codes.add(answer.code);
  }
  return { found, codes: [...codes] };
`;

const McpAnswer = z.object({
  result: z.object({ content: z.array(z.object({ text: z.string() })) }),
});

describe('assistant code mode', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const work = { model: 'kimi-k3', message: userMessage('Work it out') };

  const runCode = async (code: string) => {
    model.script(inSteps({ tool: 'runCode', input: { code } }, { text: 'Done.' }));

    await chat(t.owner(), work, undefined, PROGRAM_TIMEOUT_MS);

    return model.lastToolResult();
  };

  const mcpExecute = async (code: string) => {
    const { key } = await t.owner().apiKeys.create({
      name: 'Program key',
      kind: 'regular',
      areas: { contacts: 'read' },
      lifetimeDays: null,
    });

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
        params: { name: 'execute', arguments: { code } },
      }),
    });

    const text = await answer.text();

    const json = text
      .split('\n')
      .map((line) => line.replace(/^data: /, ''))
      .find((line) => line.startsWith('{'));

    return McpAnswer.parse(JSON.parse(json ?? text))
      .result.content.map((part) => part.text)
      .join('');
  };

  const offeredTools = () => (model.chats().at(-1)?.tools ?? []).map((tool) => tool.function.name);

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(() => model.close());

  it('is on until an admin turns it off, and reading files stays on', async () => {
    const hi = { model: 'kimi-k3', message: userMessage('Hi') };

    model.script(() => ({ text: 'Hello' }));

    await chat(t.owner(), hi);

    expect(await t.owner().assistant.settings({})).toEqual({
      codeMode: true,
      defaultProvider: null,
      defaultModel: null,
    });
    expect(offeredTools()).toEqual(expect.arrayContaining(['callApi', 'readFile', 'runCode']));
    await expect(t.member().assistant.updateSettings({ codeMode: false })).rejects.toMatchObject({
      status: 403,
    });

    await t.owner().assistant.updateSettings({ codeMode: false });
    await chat(t.owner(), hi);

    expect(offeredTools()).toContain('readFile');
    expect(offeredTools()).not.toContain('runCode');

    expect(await t.owner().assistant.updateSettings({ codeMode: true })).toEqual({
      codeMode: true,
      defaultProvider: null,
      defaultModel: null,
    });
  });

  it('runs a program that reads through callApi and returns what it computed', async () => {
    await t.owner().tags.create({ type: 'customer', name: 'Wholesale' });
    await t.owner().tags.create({ type: 'customer', name: 'Retail' });

    const result = await runCode(`
      const { data } = (await callApi('tags.list', { type: 'customer' })).result;
      const found = await searchApi('customer tags');
      return { count: data.length, names: data.map((tag) => tag.name).sort(), searched: found.procedures.length > 0 };
    `);

    expect(result).toContain('"count":2');
    expect(result).toContain('["Retail","Wholesale"]');
    expect(result).toContain('"searched":true');
    expect(offeredTools()).toContain('runCode');
  });

  it('finds a procedure by words in its description and returns its title and rules', async () => {
    const result = await runCode(`
      const found = await searchApi('a code another category has');
      const { summary, description } = found.procedures.find((p) => p.procedure === 'productCategories.create');
      return { summary, description };
    `);

    expect(result).toContain('"summary":"Add a product category"');
    expect(result).toContain('409 TAKEN (a code another category has, or the name of a category');
  });

  it('makes a change from a program as the member', async () => {
    const result = await runCode(`
      return await callApi('tags.create', { type: 'customer', name: 'From code' });
    `);

    expect(result).toContain('"changed":true');

    const tags = await t.owner().tags.list({ type: 'customer' });

    expect(tags.data.map((tag) => tag.name)).toContain('From code');
  });

  it('runs a bulk program past the MCP call cap in one call', async () => {
    const result = await runCode(MANY_CALLS);

    expect(result).toContain('"found":60');
    expect(result).toContain('"codes":[]');
  });

  it('keeps the MCP program at 50 calls and its time limit', async () => {
    const capped = await mcpExecute(MANY_CALLS);

    expect(capped).toContain('"found":50');
    expect(capped).toContain('TOO_MANY_CALLS');

    const started = Date.now();

    expect(await mcpExecute('while (true) {}')).toContain('TIMEOUT');
    expect(Date.now() - started).toBeLessThan(20_000);
  });

  it('keeps answering other requests while programs run, and frees their slots on Stop', async () => {
    model.script(
      inSteps({ tool: 'runCode', input: { code: 'while (true) {}' } }, { text: 'Done.' }),
    );

    const threads = await Promise.all(
      Array.from({ length: 4 }, async () => (await t.owner().assistant.send(work)).threadId),
    );

    await sleep(1000);

    const started = Date.now();
    const tags = await t.owner().tags.list({ type: 'customer' });

    expect(Date.now() - started).toBeLessThan(2000);
    expect(tags.data.map((tag) => tag.name)).toContain('Wholesale');

    expect(resultsOf(await follow(t.owner(), threads[0] ?? '', () => true), 'runCode')).toEqual([]);

    const stopped = Date.now();

    await Promise.all(
      threads.map(async (id) => {
        await t.owner().assistant.stopThread({ id });
        await follow(t.owner(), id);
      }),
    );

    expect(await runCode('return 7;')).toContain('"result":7');
    expect(Date.now() - stopped).toBeLessThan(4000);
  });

  it('stops a program at its memory limit and cuts long output', async () => {
    expect(await runCode('const all = []; while (true) all.push(all.length);')).toContain(
      'OUT_OF_MEMORY',
    );

    expect(await runCode('const all = []; while (true) all.push({ at: all.length });')).toContain(
      'OUT_OF_MEMORY',
    );

    const held = await runCode(`
      let megabytes = 0;
      let all = [];
      try {
        while (true) {
          all.push(new Uint8Array(1024 * 1024));
          megabytes += 1;
        }
      } catch {
        all = null;
      }
      return megabytes;
    `);

    const megabytes = Number(/"result":(\d+)/.exec(held ?? '')?.[1]);

    expect(megabytes).toBeGreaterThan(32);
    expect(megabytes).toBeLessThan(96);

    const long = await runCode("return 'y'.repeat(200000);");

    expect(long).toContain('truncated');
    expect(long.length).toBeLessThan(60_000);
  });

  it('provides standard atob, btoa, TextEncoder and TextDecoder globals inside runCode', async () => {
    const result = await runCode(`
      const text = 'Сайн байна уу — erxes 2026!';
      const bytes = new TextEncoder().encode(text);
      const roundTrip = new TextDecoder().decode(bytes);
      const encoded = btoa('hello world');
      return { roundTrip, decoded: atob(encoded), byteLength: bytes.length };
    `);

    expect(result).toContain('"roundTrip":"Сайн байна уу — erxes 2026!"');
    expect(result).toContain('"decoded":"hello world"');
  });
});
