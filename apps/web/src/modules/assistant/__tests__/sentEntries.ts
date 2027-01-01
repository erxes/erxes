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
export const waitingDocs = (mode: string, text: string, id = 5) => ({
  ...RUNNING,
  'pi.inbox': {
    items: [{ id, mode, entry: { kind: 'assistant.user', data: [{ type: 'text', text }] } }],
  },
});
