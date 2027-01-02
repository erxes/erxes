// @vitest-environment happy-dom
import type { StreamTyping } from '@erxes/core-contract';
import { atom, getDefaultStore, useAtomValue } from 'jotai';
import { act, type ComponentProps, createElement } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { mount, setUpSettings, unmount } from '~/modules/settings/__tests__/settingsHarness';
import { TypingRow } from '../TypingRow';

const live = vi.hoisted(() => ({ hear: (_typing: StreamTyping): void => undefined }));

vi.mock('@module-federation/enhanced/runtime', () => ({
  registerRemotes: () => undefined,
  loadRemote: async () => ({}),
}));

vi.mock('~/lib/live', async (load) => ({
  ...(await load<object>()),
  onTyping: (listener: (typing: StreamTyping) => void) => {
    live.hear = listener;

    return () => {
      live.hear = () => undefined;
    };
  },
}));

type RowProps = ComponentProps<typeof TypingRow>;

const second = (n: number) => new Date(Date.UTC(2026, 11, 23, 8, 0, n)).toISOString();

const sentState = atom<{ userId: string; createdAt: string }[]>([]);

const send = (userId: string, createdAt: string) =>
  act(() => getDefaultStore().set(sentState, (sent) => [...sent, { userId, createdAt }]));

/** The end of a conversation with the messages `send` adds. */
const Conversation = ({ channelId, threadId }: Pick<RowProps, 'channelId' | 'threadId'>) => {
  const messages = useAtomValue(sentState);

  return createElement(
    'section',
    { id: threadId ?? channelId },
    'Start',
    createElement(TypingRow, { channelId, threadId, messages, members: new Map() }),
  );
};

const type = (over: Partial<StreamTyping>) =>
  act(() =>
    live.hear({ channelId: 'deals', threadId: null, userId: 'bat', at: second(1), ...over }),
  );

const pass = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

const shown = (id: string) =>
  document.querySelector(`#${id}`)?.textContent?.replace('Start', '') ?? null;

beforeAll(setUpSettings, 30_000);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  // Signals outlive a page by seconds; the next test starts without them.
  pass(60_000);
  vi.useRealTimers();
  unmount();
});

const open = async () => {
  vi.useRealTimers();
  await mount(
    '/',
    'Start',
    createElement(
      'main',
      null,
      createElement(Conversation, { channelId: 'deals', threadId: 'offer' }),
      createElement(Conversation, { channelId: 'deals' }),
    ),
  );
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
};

describe('who is typing, after the last message', () => {
  it('shows a writer where they write, until their signals stop', async () => {
    await open();

    type({ threadId: 'offer' });
    expect(shown('offer')).toContain('Someone is typing…');
    expect(shown('deals')).toBe('');

    pass(3000);
    type({ threadId: 'offer', at: second(4) });
    pass(4000);
    expect(shown('offer')).toContain('Someone is typing…');

    pass(2000);
    expect(shown('offer')).toBe('');
  });

  it('refreshes one writer without duplicating them or extending their other thread', async () => {
    await open();
    type({ threadId: 'offer' });
    type({});
    pass(3000);
    type({ at: second(4) });

    expect(shown('deals')).toContain('Someone is typing…');
    expect(shown('offer')).toContain('Someone is typing…');

    pass(3000);
    expect(shown('offer')).toBe('');
    expect(shown('deals')).toContain('Someone is typing…');

    pass(3000);
    expect(shown('deals')).toBe('');
  });

  it('gives way to the writer’s message, and shows them again when they go on', async () => {
    await open();

    type({ at: second(1) });
    send('tuya', second(2));
    expect(shown('deals')).toContain('Someone is typing…');

    send('bat', second(3));
    expect(shown('deals')).toBe('');

    type({ at: second(4) });
    expect(shown('deals')).toContain('Someone is typing…');
  });

  it('names a few writers and counts a crowd', async () => {
    await open();

    type({ userId: 'a' });
    type({ userId: 'b' });
    expect(shown('deals')).toContain('Someone, Someone are typing…');

    type({ userId: 'c' });
    type({ userId: 'd' });
    expect(shown('deals')).toContain('4 people are typing…');
  });
});
