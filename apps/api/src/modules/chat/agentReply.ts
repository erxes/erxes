import { CHAT_ARTIFACTS_MAX } from '@erxes/core-contract';
import {
  type ChatArtifact,
  chatChannels,
  chatMembers,
  chatMessages,
  type Db,
  enterScope,
  users,
  withOrg,
} from '@erxes/core-db';
import { ORPCError } from '@orpc/server';
import { and, desc, eq, isNull, lte, or } from 'drizzle-orm';
import { z } from 'zod';
import { fail } from '~/http/errors';
import { MEMBER_ENTRY } from '~/modules/assistant/names';
import { askTeamAgent } from '~/modules/assistant/teamAgentTask';
import { defineJob } from '~/modules/jobs/jobs';
import { afterSend } from './messageEffects';
import { insertMessage } from './messageWrites';
import { CHAT_AGENT_QUEUE } from './names';

const Payload = z.object({ messageId: z.string(), agentId: z.string(), askerId: z.string() });

type Payload = z.infer<typeof Payload>;

/** Lines of the conversation the AI employee reads before answering. */
const CONTEXT_LINES = 20;

const askedMessage = async (tx: Db, { messageId, agentId }: Payload) => {
  const [row] = await tx
    .select({
      id: chatMessages.id,
      body: chatMessages.body,
      sections: chatMessages.sections,
      threadId: chatMessages.threadId,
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

/** The parts of erxes pages the message points to, with the words on them. */
const pickedParts = (sections: Asked['sections']) =>
  sections.length
    ? `\n\nParts of erxes pages it points to:\n${sections
        .map((section) => `- "${section.title}" on ${section.path}:\n${section.text}`)
        .join('\n')}`
    : '';

const task = (asked: Asked, lines: string) => {
  const place =
    asked.channel.kind === 'channel'
      ? `the team chat channel #${asked.channel.name}${asked.channel.topic ? ` (topic: ${asked.channel.topic})` : ''}`
      : 'a direct conversation in the team chat';

  return `You are ${asked.agentName ?? 'an AI employee'}, a teammate in ${place}. A teammate wrote to you; your answer is posted as your chat message. Answer in Markdown, short and conversational as in a chat: no interface blocks, forms or questions to fill in. Look records up first when the message is about them. When they ask for a report, a table or a document, deliver it with createArtifact: every file you make that way is attached to your message for everyone in the conversation, so say in one sentence what it holds and never paste its content or blocks into the answer.\n\nRecent conversation:\n${lines}\n\nThe message to answer:\n${asked.body}${pickedParts(asked.sections)}`;
};

type Answer = { body: string; artifacts: ChatArtifact[] };

const answerOf = (orgId: string, payload: Payload, asked: Asked, lines: string): Promise<Answer> =>
  askTeamAgent(orgId, payload.askerId, {
    agentId: payload.agentId,
    title: asked.body.slice(0, 80),
    background: true,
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

/** Posts the answer as the AI employee: in the thread, or straight back in its direct chat. */
const postAnswer = (orgId: string, payload: Payload, asked: Asked, answer: Answer) =>
  withOrg(orgId, (tx) =>
    enterScope(
      { type: 'user', userId: payload.agentId, role: 'member', permissions: [], assistant: 'org' },
      orgId,
      async () => {
        const threadId =
          asked.channel.kind === 'direct' && !asked.threadId ? null : (asked.threadId ?? asked.id);

        const message = await insertMessage(tx, {
          channelId: asked.channel.id,
          threadId,
          body: answer.body || '…',
          artifacts: answer.artifacts,
          mentions: asked.channel.kind === 'channel' ? [payload.askerId] : [],
        });

        if (message) await afterSend(tx, asked.channel, message);
      },
    ),
  );

export const chatAgentJob = defineJob({
  queue: CHAT_AGENT_QUEUE,
  payload: Payload,
  retry: { attempts: 1 },
  timeoutSeconds: 600,
  async handle({ orgId, payload }) {
    const found = await withOrg(orgId, async (tx) => {
      const asked = await askedMessage(tx, payload);

      return asked ? { asked, lines: await transcript(tx, asked) } : null;
    });

    if (!found) return;

    const answer = await answerOf(orgId, payload, found.asked, found.lines);

    await postAnswer(orgId, payload, found.asked, answer);
  },
  async onDead({ orgId, payload }, _error, tx) {
    const asked = await askedMessage(tx, payload);

    if (asked)
      await enterScope(
        {
          type: 'user',
          userId: payload.agentId,
          role: 'member',
          permissions: [],
          assistant: 'org',
        },
        orgId,
        () =>
          insertMessage(tx, {
            channelId: asked.channel.id,
            threadId: asked.threadId ?? asked.id,
            body: "I couldn't answer this time. Mention me again to try once more.",
          }),
      );
  },
});
