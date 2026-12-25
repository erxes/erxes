import { CHAT_NOTIFIED_KINDS } from '@erxes/core-db/enums';
import { oc } from '@orpc/contract';
import { z } from 'zod';
import { Id } from './common';
import { COMMON_ERRORS } from './errors';

/** `plugins.memberToken`'s answer: the member's chat token and when it ends. */
export const MemberChatToken = z.object({
  token: z.string(),
  expiresAt: z.iso.datetime(),
  userId: Id,
});

/**
 * Core's event to the plugins with chat:members when chat notifies members: a mention, or a
 * message in their direct or group conversation. It names who and where, never the words: the
 * plugin reads the message as each of them (`plugins.memberToken`), as its app shows it.
 * Webhooks never get it.
 */
export const CHAT_NOTIFIED_EVENT = 'core.chat.notified';

export const ChatNotified = z.object({
  kind: z.enum(CHAT_NOTIFIED_KINDS),
  /** The members told, who may read the conversation and haven't silenced it. */
  userIds: z.array(Id).min(1),
  channelId: Id,
  threadId: Id.nullable(),
  messageId: Id,
});

export type ChatNotified = z.infer<typeof ChatNotified>;

const base = oc.errors(COMMON_ERRORS);

/** A plugin's app chatting as the member who signed in to it (in `pluginsContract`). */
export const pluginMemberChatContract = {
  memberToken: base
    .route({
      method: 'POST',
      path: '/plugins/member-token',
      summary: 'Get a member chat token',
      description:
        "A 15-minute token that acts as one active team member in team chat only (`/chat/channels`, `/chat/direct`, `/chat/groups`, `/chat/people`, `/chat/messages`, `/chat/search`, `/chat/calls`, their own `/chat/categories`, `/stream`, and `/files` to attach and open a message's files), for the plugin's app they signed in to (plugins with chat:members). The plugin vouches for who they are, so members who don't sign in to erxes chat too. 404 NOT_FOUND when no active member has this id",
    })
    .input(z.object({ userId: Id }))
    .output(MemberChatToken),
};
