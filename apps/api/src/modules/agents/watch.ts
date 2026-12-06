import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { Op } from '@earendil-works/chord/delta';
import type {
  ConversationId,
  ConversationView,
  EntryQuery,
  Harness,
} from '@earendil-works/pi-durable';
import { Repeater } from '@repeaterjs/repeater';
import { isDraining } from '~/lib/lifecycle';
import { liveHub } from '~/modules/live/hub';
import type { Agent, AgentScope } from './agent';
import { holdHere, open, watchHold } from './host';
import { StorageBusy } from './storage';

const WINDOW = { min: 100, max: 200 };

const readOnly = async <T>(
  agent: Agent,
  scope: AgentScope,
  read: (harness: Harness) => Promise<T>,
) => {
  const { harness } = await open(agent, scope, true);

  try {
    return await read(harness);
  } finally {
    await harness.close(BACKGROUND_CONTEXT);
  }
};

/** Reads a conversation as stored: a read-only Harness over what was committed, with no setup. */
const readView = (agent: Agent, scope: AgentScope, conversationId: ConversationId) =>
  readOnly(agent, scope, async (harness) => {
    const conversation = await harness.conversation(conversationId, BACKGROUND_CONTEXT);

    if (!conversation) return null;

    const watch = await conversation.watch(BACKGROUND_CONTEXT, WINDOW);

    await watch.stop();

    return watch.value;
  });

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

    const watch = await conversation.watch(BACKGROUND_CONTEXT, WINDOW);
    const end = () => stop();

    signal.addEventListener('abort', end, { once: true });
    liveHub.on('closing', end);
    void watch.closed.finally(end);
    watch.start(async (call) => {
      if (call.kind === 'value') await push({ ops: call.ops });
    });
    await push({ value: watch.value });

    if (signal.aborted || isDraining()) end();

    await stop;
    liveHub.off('closing', end);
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
  const held = isDraining()
    ? { error: new StorageBusy('The server is shutting down') }
    : await watchHold(agent, scope).catch((error: unknown) => ({ error }));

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

export type HistoryQuery = Omit<EntryQuery, 'conversationId'>;

const pageOf = async (
  harness: Harness,
  conversationId: ConversationId,
  query: HistoryQuery,
  limit: number,
) => {
  const conversation = await harness.conversation(conversationId, BACKGROUND_CONTEXT);

  if (!conversation) return { entries: [], more: false };

  const page = await conversation.entries(query, limit, undefined, BACKGROUND_CONTEXT);

  return { entries: [...page.items], more: page.next !== undefined };
};

export const readConversationEntries = async (
  agent: Agent,
  scope: AgentScope,
  conversationId: ConversationId,
  query: HistoryQuery,
  limit: number,
) => {
  const held = await holdHere(agent, scope);

  if (!held) {
    return readOnly(agent, scope, (harness) => pageOf(harness, conversationId, query, limit));
  }

  try {
    return await pageOf(held.harness, conversationId, query, limit);
  } finally {
    held.release();
  }
};
