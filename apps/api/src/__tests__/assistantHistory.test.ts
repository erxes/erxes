import { applyImmutable } from '@earendil-works/chord/delta';
import type { ConversationView } from '@earendil-works/pi-durable';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { config } from '~/config';
import { userMessage } from './assistantChat';
import { useTestDatabase } from './db';
import { fakeResponses } from './fakeResponses';
import { leaksIn, locked, POOL_KEY, settled } from './lockedModel';
import { useTwoOrgs } from './support';

const ROUNDS = 70;

describe('a long conversation’s history', { timeout: 120_000 }, () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let pool: Awaited<ReturnType<typeof fakeResponses>>;

  beforeAll(async () => {
    pool = await fakeResponses(POOL_KEY);
    Object.assign(config.assistant, { customProviders: locked(pool.url) });
  });

  afterAll(async () => {
    Object.assign(config.assistant, { customProviders: [] });
    await pool.close();
  });

  const settledView = async (threadId: string) => {
    let view: ConversationView | undefined;

    for await (const event of await t
      .member()
      .assistant.watch({ id: threadId }, { signal: AbortSignal.timeout(60_000) })) {
      view = 'value' in event ? event.value : applyImmutable(view, event.ops);

      if (view && settled(view)) break;
    }

    for await (const event of await t.member().assistant.watch({ id: threadId })) {
      if ('value' in event) return event.value;
    }

    throw new Error('The run did not settle');
  };

  const pagesBefore = async (threadId: string, before: number) => {
    const pages = [];
    let maxEntryId = before;

    for (;;) {
      const page = await t.member().assistant.entries({ id: threadId, maxEntryId, limit: 40 });

      pages.push(page);

      const oldest = page.entries.at(-1);

      if (!page.more || !oldest) return pages;

      maxEntryId = oldest.id - 1;
    }
  };

  it('pages a long run back to its prompt from before the watch window, naming no model', async () => {
    pool.script((request) =>
      request.input.filter((item) => item.type === 'function_call_output').length < ROUNDS
        ? { tool: 'lookup', input: {} }
        : { text: 'Looked everything up' },
    );

    const { threadId } = await t
      .member()
      .assistant.send({ message: userMessage('Look up every order') });

    const view = await settledView(threadId);

    if (view.before === undefined) throw new Error('The window holds the whole conversation');

    expect(view.entries.some((entry) => entry.kind === 'assistant.user')).toBe(false);

    const pages = await pagesBefore(threadId, view.before);
    const history = pages.flatMap((page) => page.entries);
    const ids = [...history.toReversed(), ...view.entries].map((entry) => entry.id);

    expect(ids.length).toBeGreaterThan(ROUNDS * 2);
    expect(ids).toEqual([...new Set(ids)].toSorted((a, b) => a - b));
    expect(history.every((entry) => entry.id <= (view.before ?? 0))).toBe(true);
    expect(history.find((entry) => entry.kind === 'assistant.user')?.data).toEqual([
      { type: 'text', text: 'Look up every order' },
    ]);
    expect(JSON.stringify(history)).toContain('lookup');
    expect(leaksIn(pages)).toEqual([]);

    await expect(
      t.other().assistant.entries({ id: threadId, maxEntryId: view.before }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
