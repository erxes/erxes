import { describe, expect, it } from 'vite-plus/test';
import { replyEnded } from '../replyEnded';
import type { TranscriptMessage } from '../transcriptRows';

const asked = (key: string): TranscriptMessage => ({
  role: 'user',
  key,
  parts: [{ type: 'text', text: key }],
  postedBy: null,
});

const replied = (key: string): TranscriptMessage => ({
  role: 'assistant',
  key,
  rows: [{ kind: 'text', key: `${key}-text`, text: 'Done.', streaming: false }],
  startedAt: 1,
  endedAt: 2,
});

const idle = { running: false, wasRunning: false, threadId: 'thread', sent: null };

describe('a reply ends', () => {
  it('when the panel saw it running and it stops', () => {
    expect(replyEnded({ ...idle, wasRunning: true, messages: [asked('a'), replied('b')] })).toBe(
      true,
    );
  });

  it('not while it runs', () => {
    expect(
      replyEnded({
        ...idle,
        running: true,
        wasRunning: true,
        messages: [asked('a')],
        sent: { threadId: null, from: 0 },
      }),
    ).toBe(false);
  });

  it('when a new chat’s first reply is already done the first time the panel sees the chat', () => {
    expect(
      replyEnded({
        ...idle,
        messages: [asked('a'), replied('b')],
        sent: { threadId: null, from: 0 },
      }),
    ).toBe(true);
  });

  it('when the reply to a message sent in an open chat arrives done', () => {
    const before = [asked('a'), replied('b')];

    expect(
      replyEnded({
        ...idle,
        messages: [...before, asked('c'), replied('d')],
        sent: { threadId: 'thread', from: before.length },
      }),
    ).toBe(true);
  });

  it('not for the earlier reply still shown before the sent message comes back', () => {
    const before = [asked('a'), replied('b')];

    expect(
      replyEnded({ ...idle, messages: before, sent: { threadId: 'thread', from: before.length } }),
    ).toBe(false);
    expect(
      replyEnded({
        ...idle,
        messages: [...before, asked('c')],
        sent: { threadId: 'thread', from: before.length },
      }),
    ).toBe(false);
  });

  it('not for a chat nothing was sent from, or another chat than the one sent to', () => {
    const done = [asked('a'), replied('b')];

    expect(replyEnded({ ...idle, messages: done })).toBe(false);
    expect(replyEnded({ ...idle, messages: done, sent: { threadId: 'other', from: 0 } })).toBe(
      false,
    );
  });
});
