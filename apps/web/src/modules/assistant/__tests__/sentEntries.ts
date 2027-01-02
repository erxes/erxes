import { z } from 'zod';

const Sent = z.object({ message: z.object({ id: z.string() }) });

/** What a request to `assistant.send` calls its message. */
export const idIn = (request: unknown) => Sent.parse(request).message.id;

/** The part the server keeps that id in. */
export const idPart = (request: unknown) => ({ type: 'data-id', data: { id: idIn(request) } });

export const QUESTION = 'Where do our customers come from?';

export const ASKED = {
  id: 1,
  conversationId: 0,
  kind: 'assistant.user',
  data: [{ type: 'text', text: QUESTION }],
};

export const REPLY = {
  id: 2,
  conversationId: 0,
  kind: 'pi.assistant',
  model: [{ role: 'assistant', content: [{ type: 'text', text: 'Mostly from Facebook.' }] }],
};

/** The docs of a conversation whose reply is being written. */
export const RUNNING = { 'pi.live': { run: { taskId: 'run-1' } } };

/** They hold a message that waits for that reply, too. */
export const waitingDocs = (mode: string, text: string, id = 5, ...parts: unknown[]) => ({
  ...RUNNING,
  'pi.inbox': {
    items: [
      { id, mode, entry: { kind: 'assistant.user', data: [{ type: 'text', text }, ...parts] } },
    ],
  },
});
