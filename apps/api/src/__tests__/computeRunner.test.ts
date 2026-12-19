import { type ChildProcess, spawn } from 'node:child_process';
import { EventEmitter, once } from 'node:events';
import { createInterface } from 'node:readline';
import { OfficeParser } from 'officeparser';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { frameOf, fromRunner } from '~/compute/protocol';
import { config } from '~/config';
import { inOrder } from '~/lib/sequence';
import { CODE_LIMITS, programGate, runProgram } from '~/modules/apiTools/codeMode';
import { useTestDatabase } from './db';
import { useTwoOrgs } from './support';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const Ready = z.object({
  msg: z.literal('compute runner ready'),
  address: z.object({ port: z.number() }),
});

const JobLine = z.object({
  msg: z.literal('job ended'),
  worker: z.string(),
  ended: z.string(),
  busyMs: z.number(),
});

const McpAnswer = z.object({
  result: z.object({ content: z.array(z.object({ text: z.string() })) }),
});

/** The runner as a deployment starts it: its own process, with an empty environment. */
const startRunner = async (...args: string[]) => {
  const child: ChildProcess = spawn(
    process.execPath,
    ['--import', 'tsx', 'src/compute/main.ts', '--port', '0', ...args],
    { cwd: new URL('../..', import.meta.url), env: {}, stdio: ['ignore', 'pipe', 'inherit'] },
  );

  if (!child.stdout) throw new Error('The runner has no output');

  const lines: unknown[] = [];
  const output = createInterface({ input: child.stdout });

  output.on('line', (line) => lines.push(JSON.parse(line)));
  await once(output, 'line');

  return {
    url: `http://127.0.0.1:${Ready.parse(lines[0]).address.port}`,
    jobs: () => lines.flatMap((line) => JobLine.safeParse(line).data ?? []),
    stop: async () => {
      const exited = once(child, 'exit');

      child.kill('SIGTERM');

      return z.tuple([z.number().nullable(), z.unknown()]).parse(await exited)[0];
    },
  };
};

/** A runner someone took over: answers each job with `frame` and keeps what the API sends. */
const hostileRunner = async (frame: string) => {
  const server = new WebSocketServer({ port: 0 });
  const replies: string[] = [];

  server.on('connection', (socket) => {
    socket.on('message', (data, isBinary) => {
      if (isBinary) {
        socket.send(frame);

        return;
      }

      if (Buffer.isBuffer(data)) replies.push(data.toString());

      socket.send(JSON.stringify({ type: 'failed' }));
    });
  });
  await once(server, 'listening');

  const { port } = z.object({ port: z.number() }).parse(server.address());

  return { url: `http://127.0.0.1:${port}`, replies, stop: () => server.close() };
};

describe('the compute runner', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let runner: Awaited<ReturnType<typeof startRunner>>;
  let key = '';

  const execute = async (code: string) => {
    const answer = await fetch(t.url('/core/v1/mcp'), {
      method: 'POST',
      headers: {
        ...t.headers(key),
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

    const body = (await answer.text()).split('\n').find((line) => /^(data: )?\{/.test(line));
    const { content } = McpAnswer.parse(JSON.parse(body?.replace(/^data: /, '') ?? '')).result;

    return content.map((part) => part.text).join('');
  };

  const withRunner = async <T>(url: string, run: () => Promise<T>) => {
    config.compute.url = url;

    try {
      return await run();
    } finally {
      config.compute.url = runner.url;
    }
  };

  beforeAll(async () => {
    runner = await startRunner();
    config.compute.url = runner.url;
    ({ key } = await t.owner().apiKeys.create({
      name: 'Program key',
      kind: 'regular',
      areas: { contacts: 'write', files: 'read' },
      lifetimeDays: null,
    }));
  });

  afterAll(async () => {
    config.compute.url = undefined;
    await runner.stop();
  });

  it('runs a program and reads a document there, and answers its calls as the member', async () => {
    await t.owner().tags.create({ type: 'customer', name: 'Бөөний' });

    const ast = await OfficeParser.parseOffice(Buffer.from('Баталгаа 12 сар.'), { fileType: 'md' });
    const body = Buffer.from(z.instanceof(Uint8Array).parse((await ast.to('docx')).value));

    const started = await t
      .owner()
      .files.createUpload({ name: 'warranty.docx', contentType: DOCX, size: body.length });

    await fetch(t.url(started.upload.url), {
      method: 'PUT',
      headers: started.upload.headers,
      body,
    });
    await t.owner().files.complete({ id: started.file.id });

    const result = await execute(`
      const { data } = (await callApi('tags.list', { type: 'customer' })).result;
      const { text } = await readFile('${started.file.id}');
      return { tags: data.map((tag) => tag.name), text };
    `);

    expect(result).toContain('Бөөний');
    expect(result).toContain('Баталгаа 12 сар.');
    await expect
      .poll(() => runner.jobs().map(({ worker, ended }) => `${worker}: ${ended}`))
      .toEqual(['documentText.worker: answer', 'codeMode.worker: answer']);
  });

  it('stops a program at its time limit and counts what it computed', async () => {
    expect(await execute('while (true) {}')).toContain('TIMEOUT');
    await expect.poll(() => runner.jobs().at(-1)).toMatchObject({ ended: 'aborted' });
    expect(runner.jobs().at(-1)?.busyMs).toBeGreaterThan(5000);
  });

  it('stops a program at its memory limit and runs the next one', async () => {
    expect(await execute('const all = []; while (true) all.push(all.length);')).toContain(
      'OUT_OF_MEMORY',
    );
    expect(await execute('return 7;')).toContain('7');
  });

  it('refuses jobs past its limit, and finishes the one it has when told to stop', async () => {
    const small = await startRunner('--max-jobs', '1');

    const spin = 'const until = Date.now() + 3500; while (Date.now() < until) {} return "spun";';
    const results = await withRunner(small.url, () => Promise.all([execute(spin), execute(spin)]));

    expect(results.filter((result) => result.includes('CODE_MODE_BUSY'))).toHaveLength(1);
    expect(results.filter((result) => result.includes('spun'))).toHaveLength(1);

    const program = new EventEmitter();
    const running = once(program, 'running');

    const last = withRunner(small.url, () =>
      runProgram(
        {
          code: `await __host_started(); ${spin}`,
          prelude: '',
          host: () => ({ started: () => Promise.resolve(program.emit('running')) }),
        },
        programGate(),
        { limits: CODE_LIMITS },
      ),
    );

    await running;

    expect(await small.stop()).toBe(0);
    expect(await last).toEqual({ ok: true, result: 'spun' });
  });

  it('takes the next job as soon as the last one answered, with every slot in use', async () => {
    const single = await startRunner('--max-jobs', '1');

    const gate = programGate();
    const results: unknown[] = [];

    await withRunner(single.url, () =>
      inOrder(Array.from({ length: 50 }), async () => {
        const program = { code: 'return "next";', prelude: '', host: () => ({}) };

        results.push(await runProgram(program, gate, { limits: CODE_LIMITS }));
      }),
    );

    await single.stop();

    expect(results).toEqual(Array.from({ length: 50 }, () => ({ ok: true, result: 'next' })));
  });

  it('runs nothing in the API when the runner is away', async () => {
    const before = runner.jobs().length;

    expect(await withRunner('http://127.0.0.1:1', () => execute('return 7;'))).toContain(
      'CODE_MODE_BUSY',
    );
    expect(runner.jobs()).toHaveLength(before);
  });

  it("carries a worker's bytes as a thread does, and changes nothing else", async () => {
    const sent = frameOf({ type: 'message', message: { bytes: Uint8Array.of(0, 127, 128, 255) } });
    const { bytes } = z.object({ bytes: z.string() }).parse(JSON.parse(sent));

    const message = {
      kind: 'file',
      bytes: Uint8Array.of(0, 127, 128, 255),
      pages: [Uint8Array.of(), { summary: 'Тайлан' }],
      looksLikeBytes: { [bytes]: 'YWJj' },
    };

    expect(fromRunner(Buffer.from(frameOf({ type: 'message', message })))).toEqual({
      type: 'message',
      message,
    });
    expect(fromRunner(Buffer.from(frameOf({ type: 'aborted' })))).toEqual({ type: 'aborted' });
    expect(await execute(`return { '${bytes}': 'YWJj', rows: [{ 'erxes:bytes': 'YWJj' }] };`)).toBe(
      JSON.stringify({ ok: true, result: { [bytes]: 'YWJj', rows: [{ 'erxes:bytes': 'YWJj' }] } }),
    );
  });

  it('runs only the workers it knows', async () => {
    const socket = new WebSocket(new URL('/jobs/../main', runner.url));
    const [error] = await once(socket, 'error').catch((reason: unknown) => [reason]);

    expect(String(error)).toContain('404');
  });

  it('gives a runner someone took over no more than the program had', async () => {
    const write = { type: 'call', id: 1, name: 'callApi' };
    const args = ['tags.create', JSON.stringify({ type: 'customer', name: 'Forged' })];

    const forged = await hostileRunner(
      JSON.stringify({ type: 'message', bytes: 'none', message: { ...write, args } }),
    );

    const garbled = await hostileRunner('{"type":');

    try {
      expect(await withRunner(forged.url, () => execute('return 1;'))).toContain('PROGRAM_ERROR');
      expect(forged.replies.join('')).toContain('CHANGES_DATA');
      expect(await withRunner(garbled.url, () => execute('return 1;'))).toContain('PROGRAM_ERROR');

      const { data } = await t.owner().tags.list({ type: 'customer' });

      expect(data.map((tag) => tag.name)).not.toContain('Forged');
    } finally {
      forged.stop();
      garbled.stop();
    }
  });
});
