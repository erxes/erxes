import { oc } from '@orpc/contract';
import { z } from 'zod';
import { CHAT_SHARED_KINDS } from '@erxes/core-db/enums';
import {
  CHAT_SECTIONS_MAX,
  ChatMessage,
  ChatMessageBody,
  ChatSection,
  ChatSharedItem,
  ChatVoice,
} from './chatShapes';
import { CursorQuery, cursorPageOf, Id, listOf } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';

const { CHANNEL_ARCHIVED, POSTING_RESTRICTED } = ERRORS;

const base = oc.errors({ ...COMMON_ERRORS, CHANNEL_ARCHIVED, POSTING_RESTRICTED });

const MessageId = z.object({ id: Id });

/** Messages of team chat conversations: threads, reactions, pins and search. */
export const chatMessagesContract = {
  list: base
    .route({
      method: 'GET',
      path: '/chat/channels/{channelId}/messages',
      summary: 'List messages',
      description:
        "A conversation's top-level messages, newest first; a reply shows as its thread's count",
    })
    .input(CursorQuery.extend({ channelId: Id }))
    .output(cursorPageOf(ChatMessage)),
  thread: base
    .route({
      method: 'GET',
      path: '/chat/messages/{id}/thread',
      summary: 'Read a thread',
      description: 'A message and its replies, oldest first (the first 1000 replies)',
    })
    .input(MessageId)
    .output(z.object({ root: ChatMessage, replies: z.array(ChatMessage).max(1000) })),
  get: base
    .route({
      method: 'GET',
      path: '/chat/messages/{id}',
      summary: 'Get a message',
      description: 'A message in a conversation the caller may read',
    })
    .input(MessageId)
    .output(ChatMessage),
  send: base
    .route({
      method: 'POST',
      path: '/chat/channels/{channelId}/messages',
      successStatus: 201,
      summary: 'Send a message',
      description:
        "Markdown, with `mentions` (ids of the conversation's members and AI employees, notified; anyone else is dropped; an AI employee answers in the thread) and uploaded `fileIds`, and `sections`: parts of erxes pages it points to. With `threadId`, a reply in that message's thread; with `replyToId`, an answer that quotes that message. `voice` makes it a voice message, whose sound is its first file. 403 POSTING_RESTRICTED for a top-level message in an announcement channel the caller doesn't run; 409 CHANNEL_ARCHIVED",
    })
    .input(
      z
        .object({
          channelId: Id,
          body: ChatMessageBody,
          threadId: Id.optional(),
          replyToId: Id.optional(),
          mentions: z.array(Id).max(50).default([]),
          fileIds: z.array(Id).max(10).default([]),
          sections: z.array(ChatSection).max(CHAT_SECTIONS_MAX).default([]),
          voice: ChatVoice.optional(),
        })
        .refine((input) => !input.voice || input.fileIds.length === 1, {
          path: ['fileIds'],
          message: 'a voice message carries its sound, one file',
        }),
    )
    .output(ChatMessage),
  edit: base
    .route({
      method: 'PATCH',
      path: '/chat/messages/{id}',
      summary: 'Edit a message',
      description: 'Its writer rewords it; newly mentioned people are notified',
    })
    .input(MessageId.extend({ body: ChatMessageBody, mentions: z.array(Id).max(50).optional() }))
    .output(ChatMessage),
  remove: base
    .route({
      method: 'DELETE',
      path: '/chat/messages/{id}',
      summary: 'Delete a message',
      description:
        "Its writer, the conversation's owners and admins, or chat.manage. A message with replies keeps its place as deleted",
    })
    .input(MessageId)
    .output(z.object({ ok: z.literal(true) })),
  react: base
    .route({
      method: 'POST',
      path: '/chat/messages/{id}/reactions',
      summary: 'React to a message',
      description: 'Add the emoji, or take it back when the caller already reacted with it',
    })
    .input(MessageId.extend({ emoji: z.string().trim().min(1).max(32) }))
    .output(ChatMessage),
  pin: base
    .route({
      method: 'POST',
      path: '/chat/messages/{id}/pin',
      summary: 'Pin or unpin a message',
      description: 'Anyone in the conversation pins; pinned messages are listed at its top',
    })
    .input(MessageId.extend({ pinned: z.boolean() }))
    .output(ChatMessage),
  pinned: base
    .route({
      method: 'GET',
      path: '/chat/channels/{channelId}/pinned',
      summary: 'List pinned messages',
      description: 'Newest pin first',
    })
    .input(z.object({ channelId: Id }))
    .output(listOf(ChatMessage)),
  shared: base
    .route({
      method: 'GET',
      path: '/chat/channels/{channelId}/shared',
      summary: 'List what was shared',
      description:
        'Files or links from the conversation’s messages, newest first: `media` (photos and videos), `files`, `voice` or `links`',
    })
    .input(CursorQuery.extend({ channelId: Id, kind: z.enum(CHAT_SHARED_KINDS) }))
    .output(cursorPageOf(ChatSharedItem)),
  sharedCounts: base
    .route({
      method: 'GET',
      path: '/chat/channels/{channelId}/shared/counts',
      summary: 'Count what was shared',
      description: 'How many photos and videos, files, voice messages and links it has',
    })
    .input(z.object({ channelId: Id }))
    .output(z.object({ media: z.int(), files: z.int(), voice: z.int(), links: z.int() })),
  search: base
    .route({
      method: 'GET',
      path: '/chat/search',
      summary: 'Search messages',
      description:
        'Messages containing the words, in conversations the caller is in (or one of them), newest first',
    })
    .input(
      CursorQuery.extend({
        query: z.string().trim().min(2).max(200),
        channelId: Id.optional(),
      }),
    )
    .output(cursorPageOf(ChatMessage)),
};
