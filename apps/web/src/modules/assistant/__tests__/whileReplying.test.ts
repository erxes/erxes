// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vite-plus/test';
import {
  asked,
  buttonOf,
  deliver,
  key,
  press,
  sendFirst,
  server,
  times,
  type,
} from './sendingChat';
import { idPart, RUNNING, waitingDocs } from './sentEntries';

const replying = async () => {
  const { chat } = await sendFirst();

  await vi.waitFor(() => expect(server.watch).not.toBeNull());
  await act(async () => deliver([asked()], RUNNING));
  await vi.waitFor(() => expect(chat.textContent).toContain('Working on it'));

  return chat;
};

describe('a message sent while it replies', () => {
  it('steers it on Send, and with Ctrl or ⌘ waits its turn', async () => {
    const chat = await replying();

    const sends = async (words: string, send: () => Promise<unknown>, whenBusy: string) => {
      await type(chat, words);
      await send();
      await vi.waitFor(() =>
        expect(server.sent.at(-1)).toMatchObject({ threadId: 't1', whenBusy }),
      );
      expect(JSON.stringify(server.sent.at(-1))).toContain(words);
      await vi.waitFor(() => expect(buttonOf(chat, 'Stop')).toBeDefined());
    };

    await sends('Only this year', () => press(chat, 'Send'), 'steer');
    await vi.waitFor(() => expect(chat.textContent).toContain('after its current step'));
    await sends('Then make a chart', () => press(chat, 'Send', { ctrlKey: true }), 'followUp');
    await sends('And a table', () => press(chat, 'Send', { metaKey: true }), 'followUp');
    await sends('Only Darkhan', () => key(chat, { key: 'Enter' }), 'steer');
    await sends('Then a summary', () => key(chat, { key: 'Enter', ctrlKey: true }), 'followUp');
  });

  it('has one button: Stop over an empty box, Send over words, and no double click does both', async () => {
    const chat = await replying();

    expect(buttonOf(chat, 'Stop')).toBeDefined();
    expect(buttonOf(chat, 'Send')).toBeUndefined();

    await type(chat, 'Only this year');
    expect(buttonOf(chat, 'Stop')).toBeUndefined();

    await press(chat, 'Send');
    await vi.waitFor(() => expect(server.sent).toHaveLength(2));
    await press(chat, 'Stop', { detail: 2 });
    expect(server.stopped).toBe(0);

    await act(async () => deliver([asked()], waitingDocs('followUp', 'Then make a chart')));
    await vi.waitFor(() => expect(chat.textContent).toContain('Queued, number 1'));
    await press(chat, 'Stop', { detail: 1 });
    await vi.waitFor(() => expect(chat.querySelector('textarea')?.value).not.toBe(''));
    await press(chat, 'Send', { detail: 2 });
    expect(server.sent).toHaveLength(2);
  });

  it('leaves the next one in the box until this one is in', async () => {
    const chat = await replying();

    server.held = true;
    await type(chat, 'Only this year');
    await press(chat, 'Send');

    const sent = server.sent.length;
    const textarea = await type(chat, 'Then make a chart');

    await act(async () => textarea?.form?.requestSubmit());
    expect(textarea?.value).toBe('Then make a chart');
    expect(server.sent).toHaveLength(sent);

    server.held = false;
    await vi.waitFor(async () => {
      await act(async () => textarea?.form?.requestSubmit());
      expect(server.sent).toHaveLength(sent + 1);
    });
    expect(textarea?.value).toBe('');
  });

  it('is taken back from the list, and comes back to the box when the reply is stopped', async () => {
    const chat = await replying();

    await act(async () => deliver([asked()], waitingDocs('followUp', 'Then make a chart')));
    await vi.waitFor(() => expect(chat.textContent).toContain('Queued, number 1'));

    await press(chat, 'Take back');
    await vi.waitFor(() =>
      expect(server.takenBack).toEqual(['/core/v1/assistant/threads/t1/waiting/5']),
    );

    await act(async () => deliver([asked()], waitingDocs('followUp', 'Then a summary', 6)));
    await vi.waitFor(() => expect(chat.textContent).not.toContain('Then make a chart'));

    // Pressed again before the chat shows it gone, Stop doesn't bring the words twice.
    await press(chat, 'Stop');
    await key(chat, { key: 'Escape' });
    await vi.waitFor(() => expect(server.stopped).toBe(2));
    expect(chat.querySelector('textarea')?.value).toBe('Then a summary');
  });

  it('shows one on its way while an older one leaves, and Stop waits for no answer', async () => {
    const chat = await replying();

    await act(async () => deliver([asked()], waitingDocs('followUp', 'Then make a chart')));
    await vi.waitFor(() => expect(chat.textContent).toContain('Queued, number 1'));

    server.held = true;

    await type(chat, 'Then a summary');
    await press(chat, 'Send', { ctrlKey: true });
    await act(async () => deliver([asked()], RUNNING));
    await vi.waitFor(() => expect(chat.textContent).not.toContain('Then make a chart'));
    expect(times(chat, 'Then a summary')).toBe(1);

    await press(chat, 'Stop');
    await vi.waitFor(() => expect(server.stopped).toBe(1));
    expect(chat.querySelector('textarea')?.value).toBe('Then a summary');

    // The same words from elsewhere, which come and go first, are another message.
    await act(async () => deliver([asked()], waitingDocs('followUp', 'Then a summary', 6)));
    await vi.waitFor(() => expect(buttonOf(chat, 'Take back')).toBeDefined());
    await act(async () => deliver([asked()], RUNNING));
    await vi.waitFor(() => expect(buttonOf(chat, 'Take back')).toBeUndefined());

    // It gets in all the same: another Stop doesn't bring its words twice.
    const ours = waitingDocs('followUp', 'Then a summary', 7, idPart(server.sent.at(-1)));

    await act(async () => deliver([asked()], ours));
    await vi.waitFor(() => expect(buttonOf(chat, 'Take back')).toBeDefined());
    await key(chat, { key: 'Escape' });
    await vi.waitFor(() => expect(server.stopped).toBe(2));
    expect(chat.querySelector('textarea')?.value).toBe('Then a summary');

    // It starts no reply of its own either.
    server.held = false;
    await vi.waitFor(() => expect(server.stopped).toBe(3));

    // Those words from elsewhere come back too.
    await act(async () => deliver([asked()], RUNNING));
    await vi.waitFor(() => expect(buttonOf(chat, 'Take back')).toBeUndefined());
    await act(async () => deliver([asked()], waitingDocs('followUp', 'Then a summary', 8)));
    await vi.waitFor(() => expect(buttonOf(chat, 'Take back')).toBeDefined());
    await key(chat, { key: 'Escape' });
    expect(chat.querySelector('textarea')?.value).toBe('Then a summary\n\nThen a summary');
  });
});
