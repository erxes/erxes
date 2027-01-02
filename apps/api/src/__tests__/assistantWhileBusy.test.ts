import type { ConversationView } from '@earendil-works/pi-durable';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';
import { z } from 'zod';
import { config } from '~/config';
import { follow, liveText, textOf, userMessage, userPartsOf } from './assistantChat';
import { useTestDatabase } from './db';
import { connectProvider, fakeModel } from './fakeModel';
import { useTwoOrgs } from './support';

const KEY = 'fake-kimi-key-for-tests-0031';

const Inbox = z.object({ items: z.array(z.object({ id: z.number(), mode: z.string() })) });

const waiting = (view: ConversationView) =>
  Inbox.safeParse(view.docs['pi.inbox']).data?.items ?? [];

const MESSAGE_ID = '3f0c1a52-8a0e-4c53-9d2b-5f6f0d6f2a11';

const WORDS = Array.from({ length: 30 }, (_, index) => `word${index}`).join(' ');

describe('a message sent while the assistant replies', () => {
  useTestDatabase();

  const t = useTwoOrgs();
  let model: Awaited<ReturnType<typeof fakeModel>>;

  beforeAll(async () => {
    model = await fakeModel(KEY);
    Object.assign(config.assistant.endpoints, { kimi: model.url });
    await connectProvider(t.owner(), KEY);
  });

  afterAll(() => model.close());

  /** A reply being written, and a message sent meanwhile. */
  const addWhileBusy = async (whenBusy: 'steer' | 'followUp') => {
    model.script(({ messages }) =>
      messages.filter(({ role }) => role === 'user').length === 1
        ? { text: WORDS, delayMs: 40 }
        : { text: 'With the new one' },
    );

    const { threadId } = await t
      .owner()
      .assistant.send({ message: userMessage('Write a long list'), model: 'kimi-k3' });

    await follow(t.owner(), threadId, (view) => liveText(view).length > 0);
    await t.owner().assistant.send({
      threadId,
      message: { id: MESSAGE_ID, ...userMessage('Only weekdays') },
      whenBusy,
    });

    const view = await follow(t.owner(), threadId, (next) => waiting(next).length > 0);

    return { threadId, messageId: waiting(view)[0]?.id ?? 0, view };
  };

  it('waits in the inbox, then the same work answers it', async () => {
    const { threadId, view } = await addWhileBusy('steer');

    expect(waiting(view)).toMatchObject([{ mode: 'steer' }]);

    const done = await follow(t.owner(), threadId);

    expect(textOf(done)).toBe('With the new one');
    expect(userPartsOf(done)).toEqual([
      [{ type: 'text', text: 'Write a long list' }],
      [
        { type: 'text', text: 'Only weekdays' },
        { type: 'data-steer' },
        { type: 'data-id', data: { id: MESSAGE_ID } },
      ],
    ]);
  });

  it('is answered after the reply when it is queued', async () => {
    const { threadId, view } = await addWhileBusy('followUp');

    expect(waiting(view)).toMatchObject([{ mode: 'followUp' }]);
    expect(textOf(await follow(t.owner(), threadId))).toBe('With the new one');
  });

  it('is taken back until the reply reads it, by the chat’s member only', async () => {
    const { threadId, messageId } = await addWhileBusy('followUp');

    await expect(t.member().assistant.withdraw({ id: threadId, messageId })).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
    await expect(t.owner().assistant.withdraw({ id: threadId, messageId })).resolves.toEqual({
      withdrawn: true,
    });

    const done = await follow(t.owner(), threadId);

    expect(textOf(done)).toBe(WORDS);
    expect(userPartsOf(done)).toHaveLength(1);
    await expect(t.owner().assistant.withdraw({ id: threadId, messageId })).resolves.toEqual({
      withdrawn: false,
    });
  });
});
