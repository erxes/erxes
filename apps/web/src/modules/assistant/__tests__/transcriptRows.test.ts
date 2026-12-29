import { describe, expect, it } from 'vite-plus/test';
import { transcriptOf } from '../transcriptRows';

// Entry ids are numbers, as pi stores them.
const member = (id: number, text: string) => ({
  id,
  kind: 'assistant.user',
  data: [{ type: 'text', text }],
});

type Fields = Record<string, unknown>;

const said = (id: number, ...content: Fields[]) => ({
  id,
  kind: 'pi.assistant',
  model: [{ role: 'assistant', content, stopReason: 'stop' }],
});

const call = (id: string, name: string, args: Fields) => ({
  type: 'toolCall',
  id,
  name,
  arguments: args,
});

const result = (toolCallId: string, value: unknown, isError = false) => ({
  id: 100,
  kind: 'pi.toolResult',
  model: [
    {
      role: 'toolResult',
      toolCallId,
      toolName: 'tool',
      content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
      isError,
    },
  ],
});

const replyRows = (entries: Fields[], docs: Fields = {}) => {
  const last = transcriptOf({ entries, docs }).messages.at(-1);

  if (last?.role !== 'assistant') throw new Error('no reply');

  return last.rows;
};

const failureOf = (reason: string, detail = 'Bad key') =>
  transcriptOf({
    entries: [member(1, 'Hi')],
    docs: { 'pi.live': { runFailure: { taskId: 't', inputs: [], reason, detail } } },
  }).failure;

const changedBy = (output: Fields, tool = 'callApi') =>
  transcriptOf({
    entries: [
      member(1, 'Tag Ada'),
      said(2, call('c1', tool, { procedure: 'customers.update' })),
      result('c1', output),
    ],
    docs: {},
  }).changed;

describe('transcriptOf', () => {
  it("shows what a plugin posted in the member's chat as the plugin's, never as the member's", () => {
    const { messages } = transcriptOf({
      entries: [
        {
          id: 1,
          kind: 'assistant.plugin',
          data: {
            postedBy: { plugin: 'inventory' },
            parts: [{ type: 'text', text: 'What legs does it have?' }],
            sent: 'Answer the note about legs.',
          },
        },
        said(2, { type: 'text', text: 'Oak legs.' }),
        member(3, 'Thanks'),
      ],
      docs: {},
    });

    expect(
      messages.map((message) =>
        message.role === 'user' ? [message.postedBy, message.parts] : message.role,
      ),
    ).toEqual([
      ['inventory', [{ type: 'text', text: 'What legs does it have?' }]],
      'assistant',
      [null, [{ type: 'text', text: 'Thanks' }]],
    ]);
  });

  it('groups tool calls into one steps row whose count matches the rows it lists', () => {
    const rows = replyRows([
      member(1, 'Show me deals'),
      said(
        2,
        { type: 'thinking', thinking: 'Look up deals first.' },
        call('c1', 'searchApi', { query: 'deals' }),
      ),
      result('c1', { procedures: [] }),
      said(4, call('c2', 'callApi', { procedure: 'customers.list', input: { limit: 3 } })),
      result('c2', { ok: true, result: { data: [] } }),
      said(5, { type: 'text', text: 'Here they are.' }),
    ]);

    expect(rows.map((row) => row.kind)).toEqual(['thinking', 'steps', 'text']);

    const steps = rows.find((row) => row.kind === 'steps');

    expect(steps?.kind === 'steps' && steps.steps.map((step) => [step.name, step.status])).toEqual([
      ['searchApi', 'done'],
      ['customers.list', 'done'],
    ]);
  });

  it('keeps one reply per run between member messages, and skips pi system entries', () => {
    const { messages } = transcriptOf({
      entries: [
        { id: 0, kind: 'pi.system', model: [{ role: 'system', content: [] }] },
        member(1, 'Hi'),
        said(2, { type: 'text', text: 'Hello.' }),
        member(3, 'Thanks'),
        said(4, { type: 'text', text: 'Any time.' }),
      ],
      docs: {},
    });

    expect(messages.map((message) => [message.role, message.key])).toEqual([
      ['user', '1'],
      ['assistant', 'reply-1'],
      ['user', '3'],
      ['assistant', 'reply-3'],
    ]);
  });

  it('names a loaded skill by the skill, and a program run by what it did', () => {
    const rows = replyRows([
      member(1, 'Automate it'),
      said(
        2,
        call('s1', 'loadSkill', { name: 'author-automation' }),
        call('r1', 'runCode', { code: 'return 1;' }),
      ),
      result('s1', { ok: true, name: 'author-automation', instructions: '…' }),
      result('r1', { ok: false, code: 'TIMEOUT', message: 'The program ran past 10 seconds' }),
    ]);

    expect(rows).toMatchObject([
      {
        kind: 'steps',
        steps: [
          { tool: 'loadSkill', name: 'author-automation', status: 'done' },
          { tool: 'runCode', status: 'failed', error: 'The program ran past 10 seconds' },
        ],
      },
    ]);
  });

  it('names a remembered fact by its key and a saved skill by its name', () => {
    const rows = replyRows([
      member(1, 'Prices in MNT from now on'),
      said(
        2,
        call('m1', 'remember', { key: 'currency', content: 'Quote prices in MNT' }),
        call('k1', 'saveSkill', { name: 'weekly-summary', description: 'Sum the week' }),
      ),
      result('m1', { ok: true, key: 'currency', content: 'Quote prices in MNT' }),
      result('k1', { ok: false, code: 'TAKEN', message: 'A built-in skill has the name' }),
    ]);

    expect(rows).toMatchObject([
      {
        kind: 'steps',
        steps: [
          { tool: 'remember', name: 'currency', status: 'done' },
          { tool: 'saveSkill', name: 'weekly-summary', status: 'failed' },
        ],
      },
    ]);
  });

  it('marks a step failed when the tool errored or the API refused it', () => {
    const rows = replyRows([
      member(1, 'Clean up tags'),
      said(
        2,
        call('c3', 'callApi', { procedure: 'tags.create', input: {} }),
        call('c4', 'callApi', { procedure: 'tags.remove', input: { id: 'x' } }),
      ),
      result('c3', 'Network down', true),
      result('c4', { ok: false, code: 'NOT_FOUND', message: 'Tag not found' }),
    ]);

    expect(rows).toMatchObject([
      {
        kind: 'steps',
        steps: [
          { name: 'tags.create', status: 'failed', error: 'Network down', output: null },
          { name: 'tags.remove', status: 'failed', error: 'Tag not found' },
        ],
      },
    ]);
  });

  it('shows a call without a result as running, and an artifact as a card', () => {
    const artifact = {
      format: 'csv',
      title: 'Top customers',
      filename: 'Top-customers.csv',
      content: 'Customer\nAda',
    };

    const rows = replyRows([
      member(1, 'Make a table'),
      said(
        2,
        call('c1', 'createArtifact', { title: 'Top customers' }),
        call('c2', 'callApi', { procedure: 'deals.list' }),
      ),
      result('c1', artifact),
    ]);

    expect(rows).toMatchObject([
      { kind: 'artifact', artifact },
      { kind: 'steps', steps: [{ name: 'deals.list', status: 'running' }] },
    ]);
  });

  it('streams the message the model is writing now, after what is committed', () => {
    const live = {
      'pi.live': {
        run: { taskId: 't1', inputs: [], turns: 0 },
        generation: {
          attempt: 1,
          message: {
            role: 'assistant',
            content: [
              { type: 'thinking', thinking: 'Counting.' },
              { type: 'text', text: 'There are' },
            ],
            stopReason: 'pending',
          },
        },
      },
    };

    const view = { entries: [member(1, 'How many?')], docs: live };
    const transcript = transcriptOf(view);

    expect(transcript.running).toBe(true);
    expect(replyRows(view.entries, live)).toMatchObject([
      { kind: 'thinking', text: 'Counting.', streaming: false },
      { kind: 'text', text: 'There are', streaming: true },
    ]);

    expect(transcriptOf({ ...view, docs: {} }).running).toBe(false);
  });

  it('says why the last run ended without an answer, unless the member stopped it', () => {
    expect(failureOf('model_error')).toEqual({ kind: 'error', message: 'Bad key' });
    expect(failureOf('aborted')).toBeNull();
  });

  it('says the workspace is out of erxes AI credits, with where to buy them', () => {
    const refusal = {
      message: 'Out of credits',
      type: 'insufficient_credits',
      code: 'insufficient_credits',
      buy_url: 'https://erxes.io/organizations/acme/credits',
    };

    expect(failureOf('model_error', `402: ${JSON.stringify(refusal)}`)).toEqual({
      kind: 'credits',
      buyUrl: 'https://erxes.io/organizations/acme/credits',
    });

    expect(
      failureOf(
        'model_error',
        `402: ${JSON.stringify({ ...refusal, buy_url: 'javascript:alert(1)' })}`,
      ),
    ).toEqual({ kind: 'credits', buyUrl: null });

    expect(failureOf('model_error', '402: {"code":"insufficient_quota"}')).toMatchObject({
      kind: 'error',
    });
  });

  it('replaces a raw HTML error page from an upstream proxy with a short message', () => {
    const blocked =
      '403 <!DOCTYPE html><!--[if lt IE 7]> <html class="no-js ie6 oldie"> <![endif]-->' +
      '<head><title>Access denied | example.test</title></head>' +
      '<body><h1>Sorry, you have been blocked</h1>' +
      '<p>Ray ID: synthetic-ray-0001 • Your IP: 198.51.100.10</p></body></html>';

    expect(failureOf('model_error', blocked)).toEqual({
      kind: 'error',
      message: 'The AI service returned an unexpected error (403). Try again in a moment.',
    });

    expect(
      failureOf('model_error', '<!DOCTYPE html><html><body>502 Bad Gateway</body></html>'),
    ).toEqual({
      kind: 'error',
      message: 'The AI service returned an unexpected error. Try again in a moment.',
    });

    expect(failureOf('model_error', '400 Bad request: <html> is not allowed')).toEqual({
      kind: 'error',
      message: '400 Bad request: <html> is not allowed',
    });
  });

  it('notices a reply that changed records', () => {
    expect(changedBy({ ok: true, changed: true, result: {} })).toBe(true);
    expect(changedBy({ ok: true, result: {} })).toBe(false);
  });

  it('notices a reply that hired an AI employee or gave one work', () => {
    for (const tool of ['scheduleTask', 'manageMyWorkflows', 'delegateTask']) {
      expect(changedBy({ ok: true }, tool)).toBe(true);
      expect(changedBy({ ok: false, code: 'FORBIDDEN' }, tool)).toBe(false);
    }

    expect(changedBy({ ok: true }, 'listAiTeam')).toBe(false);
  });

  it('shows a reply that thought several times as one thought and one steps row', () => {
    const rows = replyRows([
      member(1, 'Build it'),
      said(2, { type: 'thinking', thinking: 'First.' }, call('c1', 'searchApi', { query: 'a' })),
      result('c1', { procedures: [] }),
      said(4, { type: 'thinking', thinking: 'Second.' }, call('c2', 'searchApi', { query: 'b' })),
      result('c2', { procedures: [] }),
      said(6, { type: 'thinking', thinking: 'Third.' }, { type: 'text', text: 'Done.' }),
    ]);

    expect(rows.map((row) => row.kind)).toEqual(['thinking', 'steps', 'text']);
    expect(rows[0]).toMatchObject({ text: 'First.\n\nSecond.\n\nThird.', streaming: false });
    expect(rows[1]).toMatchObject({ steps: [{ key: 'c1' }, { key: 'c2' }] });
  });
});
