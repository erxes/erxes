import type { ConversationView } from '@earendil-works/pi-durable';
import { beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { chat, userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { useErxesGateway } from './erxesGateway';
import { useTwoOrgs } from './support';

const runFailureOf = (view: ConversationView) =>
  z
    .object({ runFailure: z.object({ reason: z.string(), detail: z.string() }) })
    .safeParse(view.docs['pi.live']).data?.runFailure;

describe('upstream HTML error pages', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  const served = useErxesGateway(t, ['anthropic/claude-sonnet-5.5']);
  let gateway: ReturnType<typeof served>;

  beforeAll(() => {
    gateway = served();
  });

  it('replaces a proxy HTML error page with a short message in watch, entries and agent runs', async () => {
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
