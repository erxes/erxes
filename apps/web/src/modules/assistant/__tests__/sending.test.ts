// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vite-plus/test';
import { asked, deliver, sendFirst, server, times } from './sendingChat';
import { QUESTION, REPLY, RUNNING } from './sentEntries';

describe('the first message of a chat', () => {
  it('stays on screen, with the chat at work, until the conversation brings it', async () => {
    const { chat, started } = await sendFirst();

    await vi.waitFor(() => expect(started).toEqual(['t1']));
    await vi.waitFor(() => expect(server.watch).not.toBeNull());
    expect(times(chat, QUESTION)).toBe(1);
    expect(chat.textContent).toContain('Working on it');
    expect(chat.textContent).not.toContain('How can I help?');

    await act(async () => deliver([asked()], RUNNING));
    await vi.waitFor(() => expect(chat.querySelector('[data-row]')).not.toBeNull());
    expect(times(chat, QUESTION)).toBe(1);
    expect(chat.textContent).toContain('Working on it');

    await act(async () => deliver([asked(), REPLY], {}));
    await vi.waitFor(() => expect(chat.textContent).toContain('Mostly from Facebook.'));
    expect(times(chat, QUESTION)).toBe(1);
    expect(chat.textContent).not.toContain('Working on it');
  });

  it('stays with what went wrong when it is not sent, and goes out on Try again', async () => {
    server.failures = 1;

    const { chat, started } = await sendFirst();

    await vi.waitFor(() => expect(chat.textContent).toContain('Try again'));
    expect(times(chat, QUESTION)).toBe(1);
    expect(chat.textContent).not.toContain('Working on it');

    const retry = [...chat.querySelectorAll('button')].find((each) =>
      each.textContent.includes('Try again'),
    );

    await act(async () => retry?.click());
    await vi.waitFor(() => expect(started).toEqual(['t1']));
    expect(times(chat, QUESTION)).toBe(1);
    expect(chat.textContent).not.toContain('Try again');
  });
});
