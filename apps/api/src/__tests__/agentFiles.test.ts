import { agentFiles, files } from '@erxes/core-db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { WORKSPACE_LIMITS } from '~/modules/agents/workspace/workspaceDoc';
import { chat, resultsOf, userMessage } from './assistantChat';
import { adminDb, useTestDatabase } from './db';
import {
  type ChatRequest,
  connectProvider,
  fakeModel,
  inSteps,
  type Reply,
  systemOf,
} from './fakeModel';
import { type CoreClient, useTwoOrgs } from './support';
import { teamAgent } from './teamAgent';

const KEY = 'fake-kimi-key-for-tests-0102';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

const isSubagent = (request: ChatRequest) =>
  systemOf(request).includes('You are running as a delegated subagent');

const statusOf = async (id: string) =>
  (await adminDb().select({ status: files.status }).from(files).where(eq(files.id, id)))[0]?.status;

const pathsOf = async (api: CoreClient, actsAs?: string) =>
  (await api.assistant.files(actsAs ? { actsAs } : {})).data
    .map(({ path }) => path)
    .toSorted((a, b) => a.localeCompare(b));

describe("an agent's files", () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;
  let reporter: { id: string; userId: string };

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
    await t.owner().assistant.updateSettings({ codeMode: true });
    reporter = await teamAgent(t.owner(), 'Daily reporter');
  });

  afterAll(() => model.close());

  const upload = async (
    api: CoreClient,
    name: string,
    body: Buffer | string,
    contentType = 'text/markdown',
    agentFile = true,
  ) => {
    const bytes = Buffer.from(body);

    const { file, upload: target } = await api.files.createUpload({
      name,
      contentType,
      size: bytes.length,
      agentFile,
    });

    await fetch(t.url(target.url), { method: 'PUT', headers: target.headers, body: bytes });

    return (await api.files.complete({ id: file.id })).id;
  };

  const save = async (
    api: CoreClient,
    path: string,
    body: Buffer | string,
    { actsAs, contentType }: { actsAs?: string; contentType?: string } = {},
  ) =>
    api.assistant.saveFile({
      ...(actsAs ? { actsAs } : {}),
      path,
      fileId: await upload(api, path.split('/').at(-1) ?? path, body, contentType),
    });

  const ask = (api: CoreClient, actsAs: string | undefined, ...steps: Reply[]) => {
    model.script(inSteps(...steps));

    return chat(
      api,
      { model: 'kimi-k3', ...(actsAs ? { actsAs } : {}), message: userMessage('Go') },
      undefined,
      25_000,
    );
  };

  it('keeps, previews, replaces and deletes a file uploaded to an AI employee', async () => {
    const actsAs = reporter.userId;
    const first = await save(t.owner(), 'notes/playbook.md', '# First', { actsAs });

    expect(first).toMatchObject({
      path: 'notes/playbook.md',
      contentType: 'text/markdown',
      size: 7,
      threadId: null,
      writtenBySubagent: null,
      downloadPath: `/core/v1/files/${first.fileId}/download?download=1`,
    });
    expect(await t.member().assistant.fileContent({ id: first.id })).toEqual({
      previewable: true,
      text: '# First',
      truncated: false,
      contentType: 'text/markdown',
    });

    const second = await save(t.owner(), 'notes/playbook.md', '# Second', { actsAs });

    expect(second.id).toBe(first.id);
    expect(await statusOf(first.fileId)).toBe('deleting');
    expect((await t.owner().assistant.files({ actsAs })).data).toEqual([second]);

    await t.owner().assistant.deleteFile({ id: second.id });

    expect(await statusOf(second.fileId)).toBe('deleting');
    expect(await pathsOf(t.owner(), actsAs)).toEqual([]);
    await expect(t.owner().assistant.fileContent({ id: second.id })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('only takes a file that is also in a note off the list, replaced or deleted', async () => {
    const { id: targetId } = await t
      .owner()
      .customers.create({ firstName: 'Noted', primaryEmail: 'noted-file@mail.mn' });

    const attach = async (name: string) => {
      const fileId = await upload(t.owner(), name, '# Shared', 'text/markdown', false);

      await t.owner().activities.addNote({
        targetType: 'customer',
        targetId,
        body: JSON.stringify([{ type: 'paragraph', content: 'See the file' }]),
        mentions: [],
        fileIds: [fileId],
      });

      return fileId;
    };

    const first = await attach('first.md');
    const second = await attach('second.md');

    await t.owner().assistant.saveFile({ path: 'shared.md', fileId: first });

    const { id } = await t.owner().assistant.saveFile({ path: 'shared.md', fileId: second });

    await t.owner().assistant.deleteFile({ id });

    expect(await pathsOf(t.owner())).toEqual([]);
    expect([await statusOf(first), await statusOf(second)]).toEqual(['ready', 'ready']);
  });

  it('cuts a long text at a whole character and previews no picture or binary', async () => {
    const long = await save(t.owner(), 'long.txt', `a${'ө'.repeat(200_000)}`, {
      contentType: 'text/plain',
    });

    const read = await t.owner().assistant.fileContent({ id: long.id });

    expect(read).toMatchObject({ previewable: true, truncated: true });
    expect(read.previewable && read.text).toBe(`a${'ө'.repeat(131_071)}`);

    const picture = await save(t.owner(), 'dot.png', PNG, { contentType: 'image/png' });

    const blob = await save(t.owner(), 'blob.txt', Buffer.from([0, 1, 255]), {
      contentType: 'text/plain',
    });

    for (const { id, contentType } of [picture, blob]) {
      expect(await t.owner().assistant.fileContent({ id })).toEqual({
        previewable: false,
        contentType,
      });
    }

    for (const id of [long.id, picture.id, blob.id]) await t.owner().assistant.deleteFile({ id });
  });

  it("refuses a path outside the tree, another member's upload and an agent that is not there", async () => {
    const mine = await upload(t.owner(), 'a.md', 'a');

    await expect(
      t.owner().assistant.saveFile({ path: '../a.md', fileId: mine }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    await expect(
      t.member().assistant.saveFile({ path: 'a.md', fileId: mine }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      t.owner().assistant.saveFile({ actsAs: t.ids.member, path: 'a.md', fileId: mine }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(t.other().assistant.files({ actsAs: reporter.userId })).rejects.toMatchObject({
      status: 404,
    });
  });

  it("keeps a member's assistant files to that member", async () => {
    const own = await save(t.owner(), 'private.md', 'mine');

    expect(await pathsOf(t.owner())).toEqual(['private.md']);
    expect(await pathsOf(t.member())).toEqual([]);

    for (const api of [t.member(), t.other()]) {
      await expect(api.assistant.fileContent({ id: own.id })).rejects.toMatchObject({
        status: 404,
      });
      await expect(api.assistant.deleteFile({ id: own.id })).rejects.toMatchObject({ status: 404 });
    }

    await t.owner().assistant.deleteFile({ id: own.id });
  });

  it("gives an uploaded file to the employee's chats with every member, in each tool", async () => {
    const actsAs = reporter.userId;
    const saved = await save(t.owner(), 'notes/targets.md', 'Target: 40 orders', { actsAs });

    const { view } = await ask(
      t.member(),
      actsAs,
      { tool: 'listWorkspace', input: {} },
      { tool: 'readFile', input: { path: 'notes/targets.md' } },
      { tool: 'runCode', input: { code: "return await workspace.readText('notes/targets.md');" } },
      { tool: 'deleteWorkspace', input: { path: 'notes/targets.md' } },
      { tool: 'writeWorkspace', input: { path: 'notes/targets.md', content: 'Mine: 50' } },
      { tool: 'readFile', input: { path: 'notes/targets.md' } },
      { text: 'Read.' },
    );

    expect(resultsOf(view, 'listWorkspace')).toEqual([
      { ok: true, files: [expect.objectContaining({ path: 'notes/targets.md' })] },
    ]);
    expect(resultsOf(view, 'readFile')).toEqual([
      expect.objectContaining({ text: 'Target: 40 orders' }),
      expect.objectContaining({ text: 'Mine: 50' }),
    ]);
    expect(JSON.stringify(resultsOf(view, 'runCode'))).toContain('Target: 40 orders');
    expect(resultsOf(view, 'deleteWorkspace')).toEqual([
      expect.objectContaining({ ok: false, code: 'FILE_PROTECTED' }),
    ]);

    // The chat's own copy is newer than the uploaded one, and the team shares the chat.
    for (const api of [t.member(), t.owner()]) {
      expect((await api.assistant.files({ actsAs })).data).toEqual([
        expect.objectContaining({ path: 'notes/targets.md', size: 8 }),
      ]);
    }

    await t.owner().assistant.deleteFile({ id: saved.id });
  });

  it('gives a chat back the room of files deleted in Files', async () => {
    const fill = await ask(
      t.owner(),
      undefined,
      {
        tool: 'runCode',
        input: {
          code: `const body = 'x'.repeat(${WORKSPACE_LIMITS.maxFileBytes});
for (let i = 0; i < ${WORKSPACE_LIMITS.maxTotalBytes / WORKSPACE_LIMITS.maxFileBytes}; i++) {
  const written = await workspace.writeText('full/' + i + '.txt', body);
  if (!written.ok) return written;
}
return 'full';`,
        },
      },
      { tool: 'writeWorkspace', input: { path: 'more.md', content: 'More' } },
      { text: 'Full.' },
    );

    expect(resultsOf(fill.view, 'writeWorkspace')).toEqual([
      expect.objectContaining({ ok: false, code: 'WORKSPACE_LIMIT' }),
    ]);

    const [listed] = (await t.owner().assistant.files({})).data;

    await t.owner().assistant.deleteFile({ id: listed?.id ?? '' });
    model.script(
      inSteps(
        { tool: 'writeWorkspace', input: { path: 'more.md', content: 'More' } },
        { text: 'Written.' },
      ),
    );

    const { view } = await chat(t.owner(), {
      threadId: fill.threadId,
      model: 'kimi-k3',
      message: userMessage('Again'),
    });

    expect(resultsOf(view, 'writeWorkspace').at(-1)).toMatchObject({ ok: true, path: 'more.md' });
    await t.owner().assistant.removeThread({ id: fill.threadId });
  });

  it('shares the files with a sub-agent and lists what it wrote under its title', async () => {
    const saved = await save(t.owner(), 'leads.csv', 'name\nBat', { contentType: 'text/csv' });

    const child = inSteps(
      { tool: 'readFile', input: { path: 'leads.csv' } },
      { tool: 'writeWorkspace', input: { path: 'analysis/scored.json', content: '{"Bat":9}' } },
      { text: 'Scored.' },
    );

    const master = inSteps(
      { tool: 'runSubagent', input: { title: 'Score leads', task: 'Score leads.csv' } },
      { tool: 'readFile', input: { path: 'analysis/scored.json' } },
      { tool: 'writeWorkspace', input: { path: 'summary.md', content: 'Bat leads' } },
      { text: 'Done.' },
    );

    model.script((request) => (isSubagent(request) ? child(request) : master(request)));

    const { threadId, view } = await chat(
      t.owner(),
      { model: 'kimi-k3', message: userMessage('Score them') },
      undefined,
      25_000,
    );

    expect(JSON.stringify(model.chats().filter(isSubagent).at(-1)?.messages)).toContain('Bat');
    expect(JSON.stringify(resultsOf(view, 'readFile'))).toContain('Bat');

    const byPath = new Map(
      (await t.owner().assistant.files({})).data.map((file) => [file.path, file]),
    );

    expect(byPath.get('analysis/scored.json')).toMatchObject({
      threadId,
      writtenBySubagent: 'Score leads',
    });
    expect(byPath.get('summary.md')).toMatchObject({ threadId, writtenBySubagent: null });

    const scored = byPath.get('analysis/scored.json');

    await t.owner().assistant.deleteFile({ id: scored?.id ?? '' });
    model.script(
      inSteps(
        { tool: 'listWorkspace', input: {} },
        { tool: 'deleteWorkspace', input: { path: 'summary.md' } },
        { text: 'Ok.' },
      ),
    );

    const later = await chat(t.owner(), {
      threadId,
      model: 'kimi-k3',
      message: userMessage('What is left?'),
    });

    expect(JSON.stringify(resultsOf(later.view, 'listWorkspace'))).not.toContain('scored.json');
    expect(await pathsOf(t.owner())).toEqual(['leads.csv']);

    await t.owner().assistant.removeThread({ id: threadId });

    expect(
      await adminDb().select().from(agentFiles).where(eq(agentFiles.threadId, threadId)),
    ).toEqual([]);
    expect(await pathsOf(t.owner())).toEqual([saved.path]);
  });
});
