import {
  ASSISTANT_FILE_TYPES,
  ASSISTANT_FILES_MAX,
  type AssistantAttachment,
  assistantFileLimitMb,
} from '@erxes/core-contract';
import { chatChannels, chatMessages, type Db, files, users } from '@erxes/core-db';
import { and, desc, eq, gt, inArray, isNotNull, isNull, lte, ne, notExists, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { MB } from '~/modules/assistant/attachments';
import { visibleChannel } from './channelRows';
import { answeringAgents } from './settings.service';

export const AskedPayload = z.object({
  messageId: z.string(),
  agentId: z.string(),
  askerId: z.string(),
});

export type AskedPayload = z.infer<typeof AskedPayload>;

/** Lines of the conversation the AI employee reads before answering. */
const CONTEXT_LINES = 20;

/** The message an AI employee answers, while it still may. */
export const askedMessage = async (tx: Db, { messageId, agentId }: AskedPayload) => {
  if (!(await answeringAgents(tx, [agentId])).length) return;

  const [row] = await tx
    .select({
      id: chatMessages.id,
      body: chatMessages.body,
      sections: chatMessages.sections,
      fileIds: chatMessages.fileIds,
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

/** The message's files the AI employee can read: pictures, documents and text that aren't too big. */
export const filesOf = async (tx: Db, { fileIds }: Asked): Promise<AssistantAttachment[]> => {
  if (!fileIds.length) return [];

  const rows = await tx
    .select({ id: files.id, name: files.name, contentType: files.contentType, size: files.size })
    .from(files)
    .where(and(inArray(files.id, fileIds), inArray(files.contentType, [...ASSISTANT_FILE_TYPES])))
    .limit(ASSISTANT_FILES_MAX);

  return rows
    .filter((file) => file.size <= assistantFileLimitMb(file.contentType) * MB)
    .toSorted((a, b) => fileIds.indexOf(a.id) - fileIds.indexOf(b.id));
};

export type Asked = NonNullable<Awaited<ReturnType<typeof askedMessage>>>;

const answers = alias(chatMessages, 'chat_answers');

/**
 * The AI employee hasn't answered since the line, so its own thread lacks it. What its workflows
 * post is no answer, nor is word that it couldn't: only an answer names the thread's reply.
 */
const unansweredBy = (client: Db, agentId: string) =>
  notExists(
    client
      .select({ id: answers.id })
      .from(answers)
      .where(
        and(
          eq(answers.channelId, chatMessages.channelId),
          eq(answers.userId, agentId),
          isNotNull(answers.externalId),
          gt(answers.createdAt, chatMessages.createdAt),
        ),
      ),
  );

/**
 * What came before the message in its thread or conversation, oldest first: every line, or
 * those an AI employee that keeps its own thread of them hasn't read (`unreadBy`).
 */
export const transcript = async (tx: Db, asked: Asked, unreadBy?: string) => {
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
        ne(chatMessages.id, asked.id),
        lte(chatMessages.createdAt, asked.createdAt),
        asked.threadId
          ? or(eq(chatMessages.id, rootId), eq(chatMessages.threadId, rootId))
          : isNull(chatMessages.threadId),
        unreadBy ? unansweredBy(tx, unreadBy) : undefined,
      ),
    )
    .orderBy(desc(chatMessages.createdAt))
    .limit(CONTEXT_LINES);

  return rows
    .toReversed()
    .map((row) => `${row.name ?? row.author?.name ?? 'Someone'}: ${row.body}`);
};

/** The parts of erxes pages the message points to, with the words on them. */
const pickedParts = (sections: Asked['sections']) =>
  sections.length
    ? `\n\nParts of erxes pages it points to:\n${sections
        .map((section) => `- "${section.title}" on ${section.path}:\n${section.text}`)
        .join('\n')}`
    : '';

/** The chat shows this question above the first message, which may be no more than an answer to it. */
const OPENING = ` You opened this chat by asking what to do first. When the answer is a job, do it now. When it only names a role or an area, ask one short question with 2–4 Suggestions to find the job, and remember the role.`;

export const task = (asked: Asked, lines: string[], opens: boolean) => {
  const place =
    asked.channel.kind === 'channel'
      ? `the team chat channel #${asked.channel.name}${asked.channel.topic ? ` (topic: ${asked.channel.topic})` : ''}`
      : 'a direct conversation in the team chat';

  return `You are ${asked.agentName ?? 'an AI employee'}, a teammate in ${place}. A teammate wrote to you; your answer is posted as your chat message. Reply in 1–10 simple words by default, and never exceed 100 visible words total (prose + visible words inside A2UI components; A2UI component markup itself does not count). Put structured data, metrics, tables, charts, videos, choices or Suggestions in compact <a2ui> components with crisp labels and zero filler text or button instructions (load a2ui-design for rich layouts). Only when the teammate genuinely needs a detailed report or document requiring over 100 words, deliver it via createArtifact (attached to your message) and still keep the chat reply itself to 1–10 simple words (max 100). When they ask for a video, load create-video, call renderVideo, and embed viewPath with Video(...) in <a2ui>. Look records up first when the message is about them.${opens ? OPENING : ''}\n\nRecent conversation:\n${lines.join('\n')}\n\nThe message to answer:\n${asked.body}${pickedParts(asked.sections)}`;
};
