import { CHAT_ARTIFACTS_MAX } from '@erxes/core-contract';
import {
  caller,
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
import { callerOfRow, memberRow } from '~/http/members';
import { visibleChannel } from './channelRows';
import { openDirect } from './channels.service';
import { answeringAgents } from './settings.service';
import { askTeamAgent } from '~/modules/assistant/teamAgentTask';
import { safeUiBody } from '~/modules/assistant/ui';
import { defineJob } from '~/modules/jobs/jobs';
import { afterSend } from './messageEffects';
import { insertMessage } from './messageWrites';
import { CHAT_AGENT_QUEUE } from './names';
import { typingDuring } from './typing';

const Payload = z.object({ messageId: z.string(), agentId: z.string(), askerId: z.string() });

type Payload = z.infer<typeof Payload>;

/** Lines of the conversation the AI employee reads before answering. */
const CONTEXT_LINES = 20;

/** Read the writer's team role each time we check the channel's posting rules. */
const chatWriter = async (orgId: string, agentId: string) => {
  const row = await memberRow(orgId, agentId);

  if (row?.kind !== 'agent' || row.status !== 'active') return null;

  return { ...callerOfRow(row), assistant: 'org' as const };
};

const askedMessage = async (tx: Db, { messageId, agentId }: Payload) => {
  if (!(await answeringAgents(tx, [agentId])).length) return;

  const [row] = await tx
    .select({
      id: chatMessages.id,
      body: chatMessages.body,
      sections: chatMessages.sections,
      threadId: chatMessages.threadId,
      createdAt: chatMessages.createdAt,
      channelId: chatMessages.channelId,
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

  if (!row) return;

  const channel = await visibleChannel(tx, row.channelId);

  if (!channel?.membership || (!row.threadId && !channel.canPost)) return;

  return { ...row, channel };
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

  return `You are ${asked.agentName ?? 'an AI employee'}, a teammate in ${place}. A teammate wrote to you; your answer is posted as your chat message. Keep replies concise and visual-first: write plain Markdown for quick answers, and use an <a2ui> block whenever structured numbers, comparisons, tables, charts, cards, videos, interactive choices or Suggestions make the reply clearer than prose. Inside <a2ui>, minimize text strictly: short 1–4 word labels, compact cells, zero prose paragraphs, zero disclaimers, and zero button-click instructions (load a2ui-design for rich layouts). When they ask for a video or animated visual summary, load create-video, call renderVideo, and embed viewPath with Video(...) in <a2ui>. Look records up first when the message is about them. When they ask for a file to download or share (a report, spreadsheet or document), deliver it with createArtifact: every file you make that way is attached to your message for everyone in the conversation, so say in one sentence what it holds and never paste its content into the answer.\n\nRecent conversation:\n${lines}\n\nThe message to answer:\n${asked.body}${pickedParts(asked.sections)}`;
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
      body: safeUiBody(done.answer),
      // The newest files win when the run made more than a message holds.
      artifacts: done.artifacts.slice(-CHAT_ARTIFACTS_MAX),
    }),
    (error: unknown) => {
      if (error instanceof ORPCError)
        return { body: `I couldn't do that: ${error.message}`, artifacts: [] };

      throw error;
    },
  );

/** Recheck access after the model finishes. A normal message stays in the conversation. */
const postAnswer = async (tx: Db, payload: Payload, answer: Answer) => {
  const asked = await askedMessage(tx, payload);

  if (!asked) return;

  const message = await insertMessage(tx, {
    channelId: asked.channelId,
    threadId: asked.threadId,
    body: answer.body || '…',
    artifacts: answer.artifacts,
  });

  if (message) await afterSend(tx, asked.channel, message);
};

const PRIOR_BODY_MAX = 600;

/** Latest non-deleted message the AI employee sent in its direct chat with the current member. */
export const lastDirectFromAgent = async (orgId: string, agentId: string) => {
  const { userId } = caller('user');
  const directKey = [userId, agentId].toSorted().join(',');

  return withOrg(orgId, async (tx) => {
    const [row] = await tx
      .select({ body: chatMessages.body, createdAt: chatMessages.createdAt })
      .from(chatMessages)
      .innerJoin(chatChannels, eq(chatChannels.id, chatMessages.channelId))
      .where(
        and(
          eq(chatChannels.directKey, directKey),
          eq(chatMessages.userId, agentId),
          eq(chatMessages.kind, 'message'),
          isNull(chatMessages.threadId),
          isNull(chatMessages.deletedAt),
        ),
      )
      .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
      .limit(1);

    if (!row) return null;

    const body =
      row.body.length > PRIOR_BODY_MAX ? `${row.body.slice(0, PRIOR_BODY_MAX)}…` : row.body;

    return { body, createdAt: row.createdAt };
  });
};

/**
 * Posts an AI employee's message into its direct chat with the current member, opening the
 * conversation on first use. Does not emit `core.chat.direct` so callers send their own notice.
 */
export const postDirectFromAgent = async (
  orgId: string,
  agentId: string,
  body: string,
  automation?: { id: string; name: string },
) => {
  const employee = await chatWriter(orgId, agentId);

  if (!employee) return null;

  const channel = await withOrg(orgId, (tx) => openDirect(tx, { userIds: [agentId] }));

  const message = await enterScope(employee, orgId, () =>
    withOrg(orgId, (tx) =>
      insertMessage(tx, { channelId: channel.id, body: body || '…', automation }),
    ),
  );

  return message ? { channelId: channel.id, messageId: message.id } : null;
};

export const chatAgentJob = defineJob({
  queue: CHAT_AGENT_QUEUE,
  payload: Payload,
  retry: { attempts: 1 },
  timeoutSeconds: 600,
  async handle({ orgId, payload }) {
    const employee = await chatWriter(orgId, payload.agentId);

    if (!employee) return;

    const found = await enterScope(employee, orgId, () =>
      withOrg(orgId, async (tx) => {
        const asked = await askedMessage(tx, payload);

        return asked ? { asked, lines: await transcript(tx, asked) } : null;
      }),
    );

    if (!found) return;

    const answer = await typingDuring(orgId, found.asked, payload.agentId, () =>
      answerOf(orgId, payload, found.asked, found.lines),
    );

    const current = await chatWriter(orgId, payload.agentId);

    if (current)
      await enterScope(current, orgId, () =>
        withOrg(orgId, (tx) => postAnswer(tx, payload, answer)),
      );
  },
  async onDead({ orgId, payload }, _error, tx) {
    const employee = await chatWriter(orgId, payload.agentId);

    if (employee)
      await enterScope(employee, orgId, () =>
        postAnswer(tx, payload, {
          body: "I couldn't answer this time. Mention me again to try once more.",
          artifacts: [],
        }),
      );
  },
});
