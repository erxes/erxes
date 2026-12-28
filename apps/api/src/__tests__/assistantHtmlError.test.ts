import type { ConversationView } from '@earendil-works/pi-durable';
import { AssistantEntry } from '@erxes/core-contract/assistantEntries';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import type { AgentWatchEvent } from '~/modules/agents/watch';
import { lockedEntries, lockedEvents } from '~/modules/assistant/lockedView';
import { chat, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { useErxesGateway } from './erxesGateway';
import { useTwoOrgs } from './support';

const runFailureOf = (view: ConversationView) =>
  z
    .object({ runFailure: z.object({ reason: z.string(), detail: z.string() }) })
    .safeParse(view.docs['pi.live']).data?.runFailure;

const View = z.custom<ConversationView>(
  (value) => typeof value === 'object' && value !== null && 'entries' in value && 'docs' in value,
);

describe('lockedView HTML scrubbing', () => {
  it('passes non-error unlocked views and streaming deltas through unchanged', async () => {
    const html = '<html><body>Invoice detail</body></html>';

    const actionEntry = AssistantEntry.parse({
      id: 1,
      conversationId: 1,
      kind: 'assistant.user',
      data: [
        { type: 'data-action', data: { surfaceId: 's1', name: 'show', context: { detail: html } } },
      ],
      createdAt: 1,
    });

    expect(lockedEntries([actionEntry])).toEqual([actionEntry]);

    const initial: AgentWatchEvent = {
      value: View.parse({ entries: [actionEntry], docs: { 'pi.live': {} } }),
    };

    const delta: AgentWatchEvent = {
      ops: [['a', ['docs', 'pi.live', 'generation', 'message', 'content', 0, 'text'], 'Hi']],
    };

    const failureOp: AgentWatchEvent = {
      ops: [
        ['s', ['docs', 'pi.live', 'runFailure'], { reason: 'model_error', detail: `403 ${html}` }],
      ],
    };

    async function* stream() {
      yield initial;
      yield delta;
      yield failureOp;
    }

    const received: AgentWatchEvent[] = [];

    for await (const event of lockedEvents(stream())) received.push(event);

    expect(received[0]).toBe(initial);
    expect(received[1]).toBe(delta);
    expect(received[2]).toEqual({
      ops: [
        [
          's',
          ['docs', 'pi.live', 'runFailure'],
          {
            reason: 'model_error',
            detail: 'The AI service returned an unexpected error (403). Try again in a moment.',
          },
        ],
      ],
    });
  });
});

describe('upstream HTML error pages', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const served = useErxesGateway(t, ['anthropic/claude-sonnet-5.5']);
  let gateway: ReturnType<typeof served>;

  beforeAll(() => {
    gateway = served();
  });

  it('preserves HTML in unlocked action context while scrubbing proxy HTML failures', async () => {
    const invoiceHtml = '<html><body>Invoice detail</body></html>';

    gateway.script(() => ({ text: 'Looks good.' }));

    const ok = await chat(t.member(), {
      message: {
        parts: [
          { type: 'text', text: 'Inspect this' },
          {
            type: 'data-action',
            data: { surfaceId: 's1', name: 'preview', context: { detail: invoiceHtml } },
          },
        ],
      },
    });

    const okEntries = await t.member().assistant.entries({ id: ok.threadId });

    expect(JSON.stringify(ok.view)).toContain(invoiceHtml);
    expect(JSON.stringify(okEntries)).toContain(invoiceHtml);

    const blocked =
      '<!DOCTYPE html><html><head><title>Access denied | example.test</title></head>' +
      '<body><h1>Sorry, you have been blocked</h1>' +
      '<p>Ray ID: synthetic-ray-0001 • Your IP: 198.51.100.10</p></body></html>';

    gateway.script(() => ({ status: 403, html: blocked }));

    const { threadId, view } = await chat(t.member(), {
      message: userMessage('Summarize our week'),
    });

    const expected = 'The AI service returned an unexpected error (403). Try again in a moment.';

    expect(runFailureOf(view)).toEqual({ reason: 'model_error', detail: expected });

    const { entries } = await t.member().assistant.entries({ id: threadId });
    const serialized = JSON.stringify({ view, entries });

    expect(serialized).not.toContain('<!DOCTYPE');
    expect(serialized).not.toContain('synthetic-ray-0001');
    expect(serialized).not.toContain('198.51.100.10');

    const { id } = await t.owner().agents.create({
      name: 'Blocked check',
      instructions: 'Greet people.',
      access: { areas: { products: 'read' } },
    });

    await expect(t.owner().agents.try({ id, text: 'Hi', restart: true })).rejects.toThrow(expected);

    const { data: conversations } = await t.owner().agents.runs({ id });

    expect(conversations[0]?.runs[0]?.failure).toBe(expected);
  });
});
