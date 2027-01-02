import { type AssistantChatMessage, CHAT_ARTIFACTS_MAX } from '@erxes/core-contract';
import { type ChatArtifact, chatMembers, type Db, enterScope, withOrg } from '@erxes/core-db';
import { ORPCError } from '@orpc/server';
import { and, eq } from 'drizzle-orm';
import { fail } from '~/http/errors';
import { wasStopped } from '~/modules/agents/agentRun';
import { MEMBER_ENTRY } from '~/modules/assistant/names';
import { AskedPayload, askedMessage, filesOf, task, transcript } from './askedMessage';
import { chatWriter } from './agentMessages';
import { directThread, stoppedSince } from './directThread';
import { readContents } from '~/modules/assistant/attachments';
import { askTeamAgent } from '~/modules/assistant/teamAgentTask';
import { modelInput } from '~/modules/assistant/turnContext';
import { safeUiBody } from '~/modules/assistant/ui';
import { AI_ANSWERS, defineJob } from '~/modules/jobs/jobs';
import { afterSend } from './messageEffects';
import { insertMessage } from './messageWrites';
import { CHAT_AGENT_QUEUE } from './names';
import { typingDuring } from './typing';

interface Answer {
  body: string;
  artifacts: ChatArtifact[];
  /** The reply it is: messages that joined one reply get one answer. */
  replyId?: string;
}

const found = (payload: AskedPayload) => async (tx: Db) => {
  const asked = await askedMessage(tx, payload);

  if (!asked) return null;

  const thread = await directThread(tx, asked, payload);

  const lines = await transcript(
    tx,
    asked,
    thread?.started === false ? payload.agentId : undefined,
  );

  return {
    asked,
    files: await filesOf(tx, asked),
    threadId: thread?.id,
    lines,
    opens: Boolean(thread?.started) && !lines.length,
  };
};

type Found = NonNullable<Awaited<ReturnType<ReturnType<typeof found>>>>;

/** What the AI employee says to the message; null when the asker stopped it. */
const answerOf = async (
  orgId: string,
  payload: AskedPayload,
  { asked, files, threadId, lines, opens }: Found,
): Promise<Answer | null> => {
  const parts = [
    { type: 'text', text: task(asked, lines, opens) },
    ...(files.length ? [{ type: 'data-files', data: { files } }] : []),
  ];

  return askTeamAgent(orgId, payload.askerId, {
    agentId: payload.agentId,
    title: asked.body.slice(0, 80),
    threadId,
    background: true,
    whenBusy: 'steer',
    ...(threadId && {
      stopped: () => withOrg(orgId, (tx) => stoppedSince(tx, threadId, asked.createdAt)),
    }),
    content: modelInput(parts, await readContents(orgId, files)),
    entry: {
      kind: MEMBER_ENTRY,
      data: [
        { type: 'text', text: asked.body },
        { type: 'data-chat', data: { messageId: asked.id } satisfies AssistantChatMessage },
      ],
    },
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
      replyId: `${done.threadId}:${done.answeredBy}`,
    }),
    (error: unknown) => {
      if (wasStopped(error)) return null;

      if (error instanceof ORPCError)
        return { body: `I couldn't do that: ${error.message}`, artifacts: [] };

      throw error;
    },
  );
};

/** Recheck access after the model finishes. A normal message stays in the conversation. */
const postAnswer = async (tx: Db, payload: AskedPayload, answer: Answer) => {
  const asked = await askedMessage(tx, payload);

  if (!asked) return;

  const message = await insertMessage(tx, {
    channelId: asked.channelId,
    threadId: asked.threadId,
    body: answer.body || '…',
    artifacts: answer.artifacts,
    replyId: answer.replyId,
  });

  if (message) await afterSend(tx, asked.channel, message);
};

export const chatAgentJob = defineJob({
  queue: CHAT_AGENT_QUEUE,
  payload: AskedPayload,
  ...AI_ANSWERS,
  async handle({ orgId, payload }) {
    const employee = await chatWriter(orgId, payload.agentId);

    if (!employee) return;

    const message = await enterScope(employee, orgId, () => withOrg(orgId, found(payload)));

    if (!message) return;

    const answer = await typingDuring(orgId, message.asked, payload.agentId, () =>
      answerOf(orgId, payload, message),
    );

    const current = answer && (await chatWriter(orgId, payload.agentId));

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
