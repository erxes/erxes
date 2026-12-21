import { CHAT_ARTIFACTS_MAX } from '@erxes/core-contract';
import {
  assistantThreads,
  type Caller,
  type ChatArtifact,
  chatBridgePosts,
  chatChannels,
  chatMembers,
  chatMessages,
  type Db,
  enterScope,
  users,
  withOrg,
} from '@erxes/core-db';
import { setTimeout as sleep } from 'node:timers/promises';
import { ORPCError } from '@orpc/server';
import { and, desc, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { logger } from '~/logger';
import { MEMBER_ENTRY } from '~/modules/assistant/names';
import { askTeamAgent } from '~/modules/assistant/teamAgentTask';
import { defineJob } from '~/modules/jobs/jobs';
import { afterSend } from './messageEffects';
import { insertMessage, type NewMessage } from './messageWrites';
import { CHAT_AGENT_QUEUE } from './names';
import { signalTyping } from './typing';

const log = logger.child({ component: 'chat-agent' });

const Payload = z.object({ messageId: z.string(), agentId: z.string(), askerId: z.string() });

type Payload = z.infer<typeof Payload>;

/** Lines of the conversation the AI employee reads before answering. */
const CONTEXT_LINES = 20;

const askedMessage = async (tx: Db, { messageId, agentId }: Payload) => {
  const [row] = await tx
    .select({
      id: chatMessages.id,
      body: chatMessages.body,
      threadId: sql<
        string | null
      >`coalesce(${chatMessages.threadId}, ${chatBridgePosts.messageId})`,
      bridgeId: chatMessages.bridgeId,
      createdAt: chatMessages.createdAt,
      channel: {
        id: chatChannels.id,
        kind: chatChannels.kind,
        name: chatChannels.name,
        visibility: chatChannels.visibility,
        topic: chatChannels.topic,
      },
      agentName: users.fullName,
    })
    .from(chatMessages)
    .innerJoin(chatChannels, eq(chatChannels.id, chatMessages.channelId))
    .innerJoin(
      users,
      and(eq(users.id, agentId), eq(users.kind, 'agent'), eq(users.status, 'active')),
    )
    .innerJoin(
      chatMembers,
      and(eq(chatMembers.channelId, chatChannels.id), eq(chatMembers.userId, users.id)),
    )
    .leftJoin(
      chatBridgePosts,
      and(
        eq(chatBridgePosts.messageId, chatMessages.id),
        eq(chatBridgePosts.bridgeId, chatMessages.bridgeId),
      ),
    )
    .where(
      and(
        eq(chatMessages.id, messageId),
        isNull(chatMessages.deletedAt),
        isNull(chatChannels.archivedAt),
      ),
    )
    .limit(1);

  return row;
};

type Asked = NonNullable<Awaited<ReturnType<typeof askedMessage>>>;

interface Found {
  asked: Asked;
  lines: string;
  threadId: string | undefined;
}

/** The thread the message is in, or the conversation's lines up to it, oldest first. */
const transcript = async (tx: Db, asked: Asked) => {
  const rootId = asked.threadId ?? asked.id;

  const rows = await tx
    .select({ body: chatMessages.body, name: users.fullName, author: chatMessages.author })
    .from(chatMessages)
    .leftJoin(users, eq(users.id, chatMessages.userId))
    .where(
      and(
        eq(chatMessages.channelId, asked.channel.id),
        eq(chatMessages.kind, 'message'),
        isNull(chatMessages.deletedAt),
        lte(chatMessages.createdAt, asked.createdAt),
        asked.threadId
          ? or(eq(chatMessages.id, rootId), eq(chatMessages.threadId, rootId))
          : isNull(chatMessages.threadId),
      ),
    )
    .orderBy(desc(chatMessages.createdAt))
    .limit(CONTEXT_LINES);

  return rows
    .toReversed()
    .map((row) => `${row.name ?? row.author?.name ?? 'Someone'}: ${row.body}`)
    .join('\n');
};

const task = (asked: Asked, lines: string) => {
  const place =
    asked.channel.kind === 'channel'
      ? `the team chat channel #${asked.channel.name}${asked.channel.topic ? ` (topic: ${asked.channel.topic})` : ''}`
      : 'a direct conversation in the team chat';

  return `You are ${asked.agentName ?? 'an AI employee'}, a teammate in ${place}. A teammate wrote to you; your answer is posted as your chat message. Answer in Markdown, short and conversational as in a chat: no interface blocks, forms or questions to fill in. Look records up first when the message is about them. When they ask for a report, a table or a document, deliver it with createArtifact: every file you make that way is attached to your message for everyone in the conversation, so say in one sentence what it holds and never paste its content or blocks into the answer.\n\nRecent conversation:\n${lines}\n\nThe message to answer:\n${asked.body}`;
};

type Answer = { body: string; artifacts: ChatArtifact[] };

const answeredIn = (asked: Asked) => asked.threadId;

const earlierRun = async (tx: Db, payload: Payload, asked: Asked) => {
  const rootId = answeredIn(asked);

  if (!rootId) return undefined;

  const [row] = await tx
    .select({ id: assistantThreads.id })
    .from(assistantThreads)
    .where(
      and(
        eq(assistantThreads.chatChannelId, asked.channel.id),
        eq(assistantThreads.chatRootMessageId, rootId),
        eq(assistantThreads.actsAs, payload.agentId),
        eq(assistantThreads.userId, payload.askerId),
      ),
    )
    .orderBy(desc(assistantThreads.createdAt))
    .limit(1);

  return row?.id;
};

const answerOf = (orgId: string, payload: Payload, found: Found): Promise<Answer> => {
  const { asked, lines } = found;

  return askTeamAgent(orgId, payload.askerId, {
    agentId: payload.agentId,
    threadId: found.threadId,
    title: asked.body.slice(0, 80),
    background: true,
    purpose: 'channel',
    chatChannelId: asked.channel.id,
    chatRootMessageId: answeredIn(asked),
    content: task(asked, lines),
    entry: { kind: MEMBER_ENTRY, data: [{ type: 'text', text: asked.body }] },
    check: async (tx) => {
      const [member] = await tx
        .select({ userId: chatMembers.userId })
        .from(chatMembers)
        .where(
          and(eq(chatMembers.channelId, asked.channel.id), eq(chatMembers.userId, payload.askerId)),
        )
        .limit(1);

      if (!member) throw fail('NOT_ALLOWED', 'The teammate left the conversation');
    },
  }).then(
    (done) => ({
      body: done.answer,
      // The newest files win when the run made more than a message holds.
      artifacts: done.artifacts.slice(-CHAT_ARTIFACTS_MAX),
    }),
    (error: unknown) => {
      if (error instanceof ORPCError)
        return { body: `I couldn't do that: ${error.message}`, artifacts: [] };

      throw error;
    },
  );
};

const asEmployee = (payload: Payload): Caller => ({
  type: 'user',
  userId: payload.agentId,
  role: 'member',
  permissions: [],
  assistant: 'org',
});

const postAs = async (
  tx: Db,
  orgId: string,
  payload: Payload,
  reply: Pick<NewMessage, 'body' | 'artifacts' | 'mentions'>,
) => {
  const asked = await askedMessage(tx, payload);

  if (!asked) return;

  await enterScope(asEmployee(payload), orgId, async () => {
    const message = await insertMessage(tx, {
      channelId: asked.channel.id,
      threadId: answeredIn(asked),
      ...reply,
    });

    if (message) await afterSend(tx, asked.channel, message);
  });
};

const THINKING_EVERY_MS = 3000;

const thinking = (orgId: string, payload: Payload, asked: Asked) => {
  const signal = () =>
    withOrg(orgId, (tx) =>
      signalTyping(tx, {
        orgId,
        channelId: asked.channel.id,
        userId: payload.agentId,
        threadId: answeredIn(asked),
      }),
    ).catch((error: unknown) => {
      log.warn({ err: error, channelId: asked.channel.id }, 'chat: could not say it is thinking');
    });

  const done = new AbortController();

  const beat = (): Promise<void> =>
    signal()
      .then(() => sleep(THINKING_EVERY_MS, undefined, { signal: done.signal }))
      .then(beat, () => undefined);

  void beat();

  return () => done.abort();
};

export const chatAgentJob = defineJob({
  queue: CHAT_AGENT_QUEUE,
  payload: Payload,
  retry: { attempts: 1 },
  timeoutSeconds: 600,
  async handle({ orgId, payload }) {
    const found = await withOrg(orgId, async (tx) => {
      const asked = await askedMessage(tx, payload);

      if (!asked) return null;

      return {
        asked,
        lines: await transcript(tx, asked),
        threadId: await earlierRun(tx, payload, asked),
      };
    });

    if (!found) return;

    const stop = thinking(orgId, payload, found.asked);

    const answer = await answerOf(orgId, payload, found).finally(stop);

    await withOrg(orgId, (tx) =>
      postAs(tx, orgId, payload, {
        body: answer.body || '…',
        artifacts: answer.artifacts,
        mentions:
          found.asked.channel.kind === 'channel' && !found.asked.bridgeId ? [payload.askerId] : [],
      }),
    );
  },
  async onDead({ orgId, payload }, _error, tx) {
    await postAs(tx, orgId, payload, {
      body: "I couldn't answer this time. Mention me again to try once more.",
    });
  },
});
