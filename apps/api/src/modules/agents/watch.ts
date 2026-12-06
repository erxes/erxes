import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Op } from '@earendil-works/chord/delta';
import type { ConversationId, ConversationView, Harness } from '@earendil-works/pi-durable';
import { Repeater } from '@repeaterjs/repeater';
import type { Agent, AgentScope } from './agent';
import { open, watchHold } from './host';
import { StorageBusy } from './storage';

/** Reads a conversation as stored: a read-only Harness over what was committed, with no setup. */
const readView = async (agent: Agent, scope: AgentScope, conversationId: ConversationId) => {
  const { harness } = await open(agent, scope, true);

  try {
    const conversation = await harness.conversation(conversationId, BACKGROUND_CONTEXT);

    if (!conversation) return null;

    const watch = await conversation.watch(BACKGROUND_CONTEXT);

    await watch.stop();

    return watch.value;
  } finally {
    await harness.close(BACKGROUND_CONTEXT);
  }
};

/** A conversation as a browser follows it: the view, then the Chord operations of each change. */
export type AgentWatchEvent = { value: ConversationView } | { ops: readonly Op[] };

/**
 * The conversation as this server commits it, until the client leaves or the Harness closes. A
 * change waits until the client took the one before, so pi folds the changes made meanwhile.
 */
const followHere = (harness: Harness, conversationId: ConversationId, signal: AbortSignal) =>
  new Repeater<AgentWatchEvent>(async (push, stop) => {
    const conversation = await harness.conversation(conversationId, BACKGROUND_CONTEXT);

    if (!conversation) {
      stop();

      return;
    }

    const watch = await conversation.watch(BACKGROUND_CONTEXT);

    signal.addEventListener('abort', () => stop(), { once: true });
    void watch.closed.finally(() => stop());
    watch.start(async (call) => {
      if (call.kind === 'value') await push({ ops: call.ops });
    });
    await push({ value: watch.value });
    await stop;
    await watch.stop();
  });

/**
 * Follows one conversation. The server running it streams each change as it commits, until the
 * client leaves or the Harness closes. Another server, or one that can't set the agent up now,
 * sends what is stored, without setup, and ends; the client watches again a moment later.
 */
export async function* watchConversation(
  agent: Agent,
  scope: AgentScope,
  conversationId: ConversationId,
  signal: AbortSignal,
): AsyncGenerator<AgentWatchEvent> {
  const held = await watchHold(agent, scope).catch((error: unknown) => ({ error }));

  if ('error' in held) {
    const value = await readView(agent, scope, conversationId);

    if (value) yield { value };
    else if (!(held.error instanceof StorageBusy)) throw held.error;

    return;
  }

  try {
    yield* followHere(held.harness, conversationId, signal);
  } finally {
    held.release();
  }
}
