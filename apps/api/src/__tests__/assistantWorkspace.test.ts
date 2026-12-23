import { ROOT_CONVERSATION_ID } from '@earendil-works/pi-durable';
import { files } from '@erxes/core-db';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import {
  entryAt,
  WORKSPACE_FILES,
  WORKSPACE_LIMITS,
  workspaceQuotaError,
} from '~/modules/agents/workspace/workspaceDoc';
import { pruneServerFiles } from '~/modules/files/cleanup';
import { readFileBytes } from '~/modules/files/files.service';
import { chat, errorsOf, resultsOf, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import { connectProvider, fakeModel, inSteps, lastToolResult } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0091';

const PROGRAM_TIMEOUT_MS = 25_000;

const Written = z.object({ ok: z.literal(true), path: z.string(), fileId: z.string() });

const McpAnswer = z.object({
  result: z.object({ content: z.array(z.object({ text: z.string() })) }),
});

describe('assistant virtual workspace', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  const runCode = async (code: string, threadId?: string) => {
    model.script(inSteps({ tool: 'runCode', input: { code } }, { text: 'Done.' }));

    const done = await chat(
      t.owner(),
      { model: 'kimi-k3', ...(threadId ? { threadId } : {}), message: userMessage('Run') },
      undefined,
      PROGRAM_TIMEOUT_MS,
    );

    return { threadId: done.threadId, result: model.lastToolResult(), view: done.view };
  };

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    await t.owner().assistant.updateSettings({ codeMode: true });
  });

  afterAll(() => model.close());

  it('persists workspace files across turns, slices reads, discards replaced/deleted files, and rejects traversal', async () => {
    model.script(
      inSteps(
        {
          tool: 'writeWorkspace',
          input: { path: 'notes/plan.md', content: 'Line 1\nLine 2\nLine 3', summary: 'Q4 plan' },
        },
        { tool: 'writeWorkspace', input: { path: '../escape.txt', content: 'nope' } },
        { tool: 'writeWorkspace', input: { path: '/etc/passwd', content: 'nope' } },
        { tool: 'writeWorkspace', input: { path: 'a//b.txt', content: 'nope' } },
        { tool: 'writeWorkspace', input: { path: 'a\\b.txt', content: 'nope' } },
        { text: 'Saved.' },
      ),
    );

    const first = await chat(t.owner(), { model: 'kimi-k3', message: userMessage('Save plan') });
    const writes = resultsOf(first.view, 'writeWorkspace');
    const created = Written.parse(writes[0]);

    const invalidWrites = z
      .array(z.object({ ok: z.literal(false), code: z.literal('INVALID_PATH') }))
      .parse(writes.slice(1));

    expect(invalidWrites).toHaveLength(4);

    model.script(
      inSteps(
        { tool: 'listWorkspace', input: { prefix: 'notes/' } },
        { tool: 'readFile', input: { path: 'notes/plan.md', offset: 7, limit: 6 } },
        { tool: 'writeWorkspace', input: { path: 'notes/plan.md', content: 'Updated plan' } },
        { text: 'Read and updated.' },
      ),
    );

    const second = await chat(t.owner(), {
      threadId: first.threadId,
      model: 'kimi-k3',
      message: userMessage('Read and update'),
    });

    expect(resultsOf(second.view, 'listWorkspace')).toEqual([
      {
        ok: true,
        files: [expect.objectContaining({ path: 'notes/plan.md', summary: 'Q4 plan' })],
      },
    ]);
    expect(resultsOf(second.view, 'readFile')).toEqual([
      { name: 'plan.md', text: 'Line 2', offset: 7, total: 20, more: true },
    ]);

    const replaced = Written.parse(resultsOf(second.view, 'writeWorkspace')[0]);
    const [oldRow] = await adminDb().select().from(files).where(eq(files.id, created.fileId));

    expect(oldRow?.status).toBe('deleting');

    await expect(readFileBytes(t.ids.otherOrg, replaced.fileId)).rejects.toMatchObject({
      status: 404,
    });

    model.script(
      inSteps(
        { tool: 'runCode', input: { code: `return (await readFile('${replaced.fileId}')).code;` } },
        { text: 'Checked.' },
      ),
    );

    const memberTry = await chat(t.member(), { model: 'kimi-k3', message: userMessage('Steal') });

    expect(resultsOf(memberTry.view, 'runCode')).toEqual([
      { ok: true, result: 'FILE_UNAVAILABLE' },
    ]);

    model.script(
      inSteps({ tool: 'deleteWorkspace', input: { path: 'notes/plan.md' } }, { text: 'Deleted.' }),
    );

    await chat(t.owner(), {
      threadId: first.threadId,
      model: 'kimi-k3',
      message: userMessage('Delete it'),
    });

    const [deletedRow] = await adminDb().select().from(files).where(eq(files.id, replaced.fileId));

    expect(deletedRow?.status).toBe('deleting');
  });

  it('writes large and binary workspace outputs from runCode and creates artifacts from workspacePath', async () => {
    const first = await runCode(`
      const rows = Array.from({ length: 1200 }, (_, i) => ['Item ' + i, i * 10, 'note '.repeat(6)].join(','));
      const csv = ['name,amount,note', ...rows].join('\\n');
      const saved = await workspace.writeText('exports/large.csv', csv, { summary: 'Large CSV' });
      await workspace.writeJson('data/meta.json', { count: rows.length, ok: true });
      const jsonRead = await workspace.readJson('data/meta.json');
      const bin = await workspace.writeBase64('bin/bytes.bin', 'SGVsbG8gd29ybGQ=', { contentType: 'application/octet-stream' });
      const binRead = await workspace.readBase64('bin/bytes.bin');
      return { csvSize: saved.size, jsonCount: jsonRead.data.count, binBase64: binRead.base64, binOk: bin.ok };
    `);

    const parsed = z
      .object({
        ok: z.literal(true),
        result: z.object({
          csvSize: z.number(),
          jsonCount: z.number(),
          binBase64: z.string(),
          binOk: z.literal(true),
        }),
      })
      .parse(JSON.parse(first.result));

    expect(parsed.result.csvSize).toBeGreaterThan(40_000);
    expect(parsed.result.jsonCount).toBe(1200);
    expect(parsed.result.binBase64).toBe('SGVsbG8gd29ybGQ=');

    model.script((request) =>
      lastToolResult(request) === null
        ? {
            tool: 'createArtifact',
            input: {
              format: 'csv',
              title: 'Large export',
              description: 'Every row of the export',
              workspacePath: 'exports/large.csv',
            },
          }
        : { text: 'Attached.' },
    );

    const artifactChat = await chat(t.owner(), {
      threadId: first.threadId,
      model: 'kimi-k3',
      message: userMessage('Deliver CSV artifact'),
    });

    expect(errorsOf(artifactChat.view, 'createArtifact')).toEqual([]);
    expect(resultsOf(artifactChat.view, 'createArtifact')).toEqual([
      expect.objectContaining({
        format: 'csv',
        title: 'Large export',
        filename: 'Large-export.csv',
      }),
    ]);

    // The workspace file it was made of is among the files already.
    expect(
      (await t.owner().assistant.files({})).data
        .map(({ path }) => path)
        .filter((path) => path.startsWith('artifacts/')),
    ).toEqual([]);
  });

  it('does not expose workspace or documents on stateless MCP execute', async () => {
    const { key } = await t.owner().apiKeys.create({
      name: 'Stateless key',
      kind: 'regular',
      areas: { contacts: 'read' },
      lifetimeDays: null,
    });

    const response = await fetch(t.url('/core/v1/mcp'), {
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
          arguments: { code: 'return { ws: typeof workspace, docs: typeof documents };' },
        },
      }),
    });

    const text = await response.text();

    const json = text
      .split('\n')
      .map((line) => line.replace(/^data: /, ''))
      .find((line) => line.startsWith('{'));

    const answer = McpAnswer.parse(JSON.parse(json ?? text))
      .result.content.map((part) => part.text)
      .join('');

    expect(answer).toContain('"ws":"undefined"');
    expect(answer).toContain('"docs":"undefined"');
  });

  it('reads back text of any type, and refuses bytes that are not text', async () => {
    const out = await runCode(`
      await workspace.writeText('run.log', 'line one');
      await workspace.writeText('page.html', '<p>Hi</p>');
      await workspace.writeBase64('raw.bin', '/wD+');
      return [
        (await workspace.readText('run.log')).text,
        (await workspace.readText('page.html')).text,
        (await workspace.readText('raw.bin')).code,
      ];
    `);

    expect(JSON.parse(out.result)).toEqual({
      ok: true,
      result: ['line one', '<p>Hi</p>', 'FILE_NOT_TEXT'],
    });
  });

  it('treats names every object inherits as ordinary or refused paths', async () => {
    const out = await runCode(`
      const missing = await workspace.readText('constructor');
      const proto = await workspace.writeText('__proto__', 'x');
      await workspace.writeText('constructor', 'mine');
      return [missing.code, proto.code, (await workspace.readText('constructor')).text];
    `);

    expect(JSON.parse(out.result)).toEqual({
      ok: true,
      result: ['FILE_UNAVAILABLE', 'INVALID_PATH', 'mine'],
    });
  });

  it('does not count or find files past the days they are kept', () => {
    const DAY = 24 * 60 * 60 * 1000;

    const full = (daysOld: number) => ({
      'old.bin': {
        fileId: 'f1',
        contentType: 'application/octet-stream',
        size: WORKSPACE_LIMITS.maxTotalBytes,
        updatedAt: new Date(Date.now() - daysOld * DAY).toISOString(),
        summary: null,
        writtenBy: ROOT_CONVERSATION_ID,
      },
    });

    const kept = full(WORKSPACE_FILES.days - 1);
    const gone = full(WORKSPACE_FILES.days + 1);

    expect(workspaceQuotaError(kept, 'new.txt', 1)).toContain('50 MB');
    expect(entryAt(kept, 'old.bin')?.fileId).toBe('f1');
    expect(workspaceQuotaError(gone, 'new.txt', 1)).toBeNull();
    expect(entryAt(gone, 'old.bin')).toBeUndefined();
  });

  it('discards workspace files on thread deletion and supports TTL pruning', async () => {
    const out = await runCode(`
      const saved = [];
      for (const name of ['a', 'b', 'c']) saved.push(await workspace.writeText('tmp/' + name, name));
      return saved;
    `);

    const saved = z.object({ result: z.array(Written).length(3) }).parse(JSON.parse(out.result));
    const ids = saved.result.map(({ fileId }) => fileId);

    await t.owner().assistant.removeThread({ id: out.threadId });

    const afterDelete = await adminDb()
      .select({ status: files.status })
      .from(files)
      .where(inArray(files.id, ids));

    expect(afterDelete.map(({ status }) => status)).toEqual(['deleting', 'deleting', 'deleting']);

    const second = await runCode(`return await workspace.writeText('tmp/ttl.txt', 'expire me');`);

    const expiring = Written.parse(
      z.object({ result: Written }).parse(JSON.parse(second.result)).result,
    );

    await adminDb()
      .update(files)
      .set({ createdAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) })
      .where(eq(files.id, expiring.fileId));

    await pruneServerFiles(adminDb(), WORKSPACE_FILES.source, WORKSPACE_FILES.days);

    const [afterPrune] = await adminDb().select().from(files).where(eq(files.id, expiring.fileId));

    expect(afterPrune?.status).toBe('deleting');
  });
});
