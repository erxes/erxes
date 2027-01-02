import { completeSimple } from '@earendil-works/pi-ai/compat';
import type { SubmissionId } from '@earendil-works/pi-durable';
import type { AssistantMessagePart, AssistantSendRequest } from '@erxes/core-contract';
import type { AssistantEntriesQuery } from '@erxes/core-contract/assistantEntries';
import { assistantThreads, caller, type Db, newId, requestOrgId, withOrg } from '@erxes/core-db';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { fail, notFound } from '~/http/errors';
import { logger } from '~/logger';
import { startRun, withdrawInput } from '~/modules/agents/agentRun';
import { removeAgent, stopAgent } from '~/modules/agents/host';
import { agentNamed } from '~/modules/agents/names';
import { pluginAgentName, type UsedBy } from '~/modules/agents/agent';
import { declaredAgent, pluginAgentScopeKey } from '~/modules/agents/pluginAgentScope';
import { StorageBusy } from '~/modules/agents/storage';
import { recordUsage, refuseOverLimit } from '~/modules/agents/usage';
import { readConversationEntries, watchConversation } from '~/modules/agents/watch';
import { readContents } from './attachments';
import type { ProviderKey } from './connectedProviders';
import { pickedModelKey, withServedModel } from './connections.service';
import { ASSISTANT_AGENT, MEMBER_ENTRY } from './names';
import { refuseModelChoice } from './locked';
import { lockedEntries, lockedEvents } from './lockedView';
import { modelOf, offers, runAuth, sanitizeProviderMessage } from './providers';
import { conversationIn, stopSubagents } from './subagents.service';
import { teamAgentOf } from './teamAgent';
import { isShared, noteMessage, senderOf, senderPart } from './threadMembers.service';
import { initialThinkingLevel } from './thinkingEffort';
import { findThread, openThread, removableThread, removeThread } from './threads.service';
import { modelInput, readTurnContext, withTurnContext } from './turnContext';

const TITLE_INSTRUCTIONS =
  'Write a short title of at most six words for a conversation that starts with the message below. Use the language of the message. Reply with the title only, without quotes or punctuation at the end.';

const TITLE_LIMIT = 120;

const log = logger.child({ component: 'assistant' });

/** The message's parts as the transcript keeps them, for the panel to show. */
const StoredParts = z.array(z.json());

type Thread = typeof assistantThreads.$inferSelect;

const createThread = async (
  client: Db,
  { plugin, agentKey, instance, actsAs }: AssistantSendRequest,
) => {
  const userId = caller('user').userId;

  if (actsAs) return openThread(client, { userId, actsAs });

  if (!plugin || !agentKey || !instance) return openThread(client, { userId });

  await declaredAgent(client, plugin, agentKey);

  return openThread(client, { userId, plugin, agentKey, instance });
};

const threadAgent = ({ id, orgId, plugin, agentKey, instance }: Thread) =>
  plugin && agentKey && instance
    ? {
        agent: agentNamed(pluginAgentName(plugin, agentKey)),
        scope: { orgId, key: pluginAgentScopeKey(orgId, { instance, conversation: id }) },
      }
    : { agent: agentNamed(ASSISTANT_AGENT), scope: { orgId, key: id } };

/** The tokens count for the member who sends the message, in a shared chat too. */
const threadUsedBy = ({ plugin, agentKey }: Thread, employeeId?: string): UsedBy => {
  const { userId } = caller('user');

  if (employeeId) return { source: 'agent', agentId: employeeId, userId };

  return plugin && agentKey
    ? { source: 'plugin_agent', plugin, agentKey, userId }
    : { source: 'assistant', userId };
};

/**
 * The AI employee the message goes to, if any. A new chat needs one that is active; a chat with
 * one who left goes on, and its run says they are gone.
 */
const employeeOf = async (client: Db, { threadId, actsAs }: AssistantSendRequest) => {
  const userId = threadId ? (await findThread(client, threadId)).actsAs : actsAs;
  const found = userId ? await teamAgentOf(client, userId) : undefined;

  if (!threadId && userId && !found) throw notFound('Agent');

  return found?.agent;
};

type Employee = Awaited<ReturnType<typeof employeeOf>>;

/** The model the member picked, else the AI employee's own while its provider is offered. */
const modelAsked = ({ provider, model }: AssistantSendRequest, employee: Employee) => {
  const own = employee?.provider && !offers(employee.provider) ? undefined : employee;

  return {
    provider: provider ?? own?.provider ?? undefined,
    model: model ?? (provider ? undefined : (own?.model ?? undefined)),
  };
};

const cleanTitle = (text: string) =>
  text
    .replace(/^["'`\s]+|["'`.\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, TITLE_LIMIT);

const titleThread = async (
  { id: threadId, orgId }: Thread,
  usedBy: UsedBy,
  key: ProviderKey,
  modelId: string,
  prompt: string,
) => {
  const model = modelOf(key, modelId);

  if (!model || !prompt) return;

  const answer = await completeSimple(
    model,
    {
      systemPrompt: TITLE_INSTRUCTIONS,
      messages: [{ role: 'user', content: prompt.slice(0, 2000), timestamp: Date.now() }],
    },
    { ...runAuth(key), maxTokens: 64, signal: AbortSignal.timeout(30_000) },
  );

  await recordUsage({ orgId, key: threadId }, usedBy, answer);

  if (answer.stopReason === 'error') {
    log.warn(
      {
        threadId,
        provider: key.provider,
        reason: sanitizeProviderMessage(answer.errorMessage, key.apiKey),
      },
      'assistant: no title for the thread',
    );

    return;
  }

  const title = cleanTitle(
    answer.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join(''),
  );

  if (!title) return;

  await withOrg(orgId, (tx) =>
    tx
      .update(assistantThreads)
      .set({ title })
      .where(and(eq(assistantThreads.id, threadId), isNull(assistantThreads.title))),
  );
};

/** Marks a message sent to join the reply being written, which the reply before it ends at. */
const STEER_PART: AssistantMessagePart = { type: 'data-steer' };

const refuseElsewhere = (error: unknown): never => {
  if (error instanceof StorageBusy)
    throw fail('ASSISTANT_BUSY', 'Another server is writing in this thread; try again shortly');

  throw error;
};

/**
 * Sends the member's message to a thread's conversation, starting the thread without an id. The
 * reply runs on this server; the panel follows it with `watchThread`.
 */
export const sendMessage = async (request: AssistantSendRequest) => {
  refuseModelChoice({ provider: request.provider, model: request.model });

  const orgId = requestOrgId();
  const turn = await withOrg(orgId, () => readTurnContext(request.message));
  const contents = await readContents(orgId, [...turn.files, ...turn.snapshots]);

  const { threadId } = request;
  const employee = await withOrg(orgId, (tx) => employeeOf(tx, request));

  if (employee) await refuseOverLimit(orgId, { ...employee, inTeam: true });

  const { thread, usedBy, picked, parts } = await withOrg(orgId, async (tx) => {
    const row = threadId ? await findThread(tx, threadId) : await createThread(tx, request);

    if (row.channelId)
      throw fail('NOT_ALLOWED', 'Write in the direct chat: its AI employee answers there');

    const ran = threadUsedBy(row, employee?.id);
    const usable = await pickedModelKey(tx, { ...modelAsked(request, employee), usedBy: ran });

    await tx
      .update(assistantThreads)
      .set({ updatedAt: sql`now()` })
      .where(eq(assistantThreads.id, row.id));

    const sender: AssistantMessagePart[] = isShared(row)
      ? [senderPart(await senderOf(tx, caller('user').userId))]
      : [];

    return {
      thread: row,
      usedBy: ran,
      picked: usable,
      parts: [
        ...sender,
        ...(await withTurnContext(tx, row.id, request.message.parts, turn)),
        ...(request.whenBusy === 'steer' ? [STEER_PART] : []),
        ...(request.message.id ? [{ type: 'data-id', data: { id: request.message.id } }] : []),
      ],
    };
  });

  const key = await withServedModel(picked);
  const modelId = key.model;
  const { agent, scope } = threadAgent(thread);

  await startRun(
    agent,
    scope,
    {
      type: 'input',
      requestId: `assistant-reply:${thread.id}:${newId()}`,
      ...(request.whenBusy ? { whenBusy: request.whenBusy } : {}),
      content: modelInput(parts, contents),
      entry: { kind: MEMBER_ENTRY, data: StoredParts.parse(parts) },
    },
    thread.plugin
      ? undefined
      : {
          model: { provider: key.provider, modelId },
          thinkingLevel: initialThinkingLevel(key.provider, modelId, 'chat'),
        },
  ).catch(async (error: unknown) => {
    if (!request.threadId) {
      await withOrg(orgId, async (tx) => {
        await removeAgent(tx, agent, scope);
        await tx.delete(assistantThreads).where(eq(assistantThreads.id, thread.id));
      });
    }

    return refuseElsewhere(error);
  });

  if (isShared(thread))
    await withOrg(orgId, (tx) => noteMessage(tx, thread.id, caller('user').userId));

  if (thread.title === null) {
    const prompt = parts
      .flatMap((part) =>
        part.type === 'text' && typeof part['text'] === 'string' ? [part['text']] : [],
      )
      .join(' ')
      .trim();

    titleThread(thread, usedBy, key, modelId, prompt).catch((error: unknown) => {
      log.warn({ err: error, threadId: thread.id }, 'assistant: no title for the thread');
    });
  }

  return { threadId: thread.id };
};

type Followed = Pick<AssistantEntriesQuery, 'id' | 'conversationId'>;

/** The caller's thread with the conversation of it they read: its own or a sub-agent's. */
const followedIn = ({ id, conversationId }: Followed) =>
  withOrg(requestOrgId(), async (tx) => {
    const thread = await findThread(tx, id);

    return {
      ...threadAgent(thread),
      conversationId: await conversationIn(tx, thread.id, conversationId),
    };
  });

/** The thread's conversation, or one of its sub-agents', as it commits; see `watchConversation`. */
export async function* watchThread(followed: Followed, signal: AbortSignal) {
  const { agent, scope, conversationId } = await followedIn(followed);

  yield* lockedEvents(watchConversation(agent, scope, conversationId, signal));
}

export const threadEntries = async ({
  id,
  conversationId: asked,
  limit,
  ...query
}: AssistantEntriesQuery) => {
  const { agent, scope, conversationId } = await followedIn({ id, conversationId: asked });
  const page = await readConversationEntries(agent, scope, conversationId, query, limit);

  return { entries: lockedEntries(page.entries), more: page.more };
};

/** Stops the thread's reply on whichever server writes it; what it wrote stays. */
export const stopThread = async (id: string) => {
  const orgId = requestOrgId();

  // Committed before the run is looked for: a reply about to begin reads it and doesn't.
  const { agent, scope } = await withOrg(orgId, async (tx) => {
    const thread = await findThread(tx, id);

    await tx
      .update(assistantThreads)
      .set({ stoppedAt: sql`now()` })
      .where(eq(assistantThreads.id, id));

    return threadAgent(thread);
  });

  await withOrg(orgId, async (tx) => {
    await stopAgent(tx, agent, scope);
    await stopSubagents(tx, id);
  });

  return { ok: true as const };
};

/** Takes back a message that waits for the reply being written; see `withdrawInput`. */
export const withdrawMessage = async (id: string, messageId: SubmissionId) => {
  const { agent, scope } = threadAgent(await withOrg(requestOrgId(), (tx) => findThread(tx, id)));

  return { withdrawn: await withdrawInput(agent, scope, messageId).catch(refuseElsewhere) };
};

/** Deletes a thread with its conversation. */
export const deleteThread = async (client: Db, id: string) => {
  const { agent, scope } = threadAgent(await removableThread(client, id));

  await removeAgent(client, agent, scope);

  return removeThread(client, id);
};
