import { oc } from '@orpc/contract';
import { z } from 'zod';
import {
  ChatChannel,
  ChatChannelFields,
  ChatChannelMember,
  ChatMemberRole,
  ChatNotifyLevel,
  ChatSettings,
  ChatSettingsChanges,
} from './chatShapes';
import { Id, isoDate, listOf } from './common';
import { COMMON_ERRORS, ERRORS } from './errors';

const { CHANNEL_ARCHIVED, DEFAULT_CHANNEL } = ERRORS;

const base = oc.errors({ ...COMMON_ERRORS, CHANNEL_ARCHIVED, DEFAULT_CHANNEL });

const ok = z.object({ ok: z.literal(true) });

const ChannelId = z.object({ id: Id });

const someChange = (value: Record<string, unknown>) =>
  Object.keys(value).some((key) => key !== 'id');

/**
 * Team chat: channels, direct conversations and who is in them. Any member chats; a channel's
 * owners and admins (and members with `chat.manage`) run it.
 */
export const chatContract = {
  channels: base
    .route({
      method: 'GET',
      path: '/chat/channels',
      summary: 'List my conversations',
      description:
        "The caller's channels and direct conversations, most recent first, with unread counts. The organisation's default channel is made, and the caller put in it, on the first call",
    })
    .output(listOf(ChatChannel)),
  browse: base
    .route({
      method: 'GET',
      path: '/chat/channels/browse',
      summary: 'Find channels to join',
      description: 'Public channels the caller may see (their role is allowed), joined or not',
    })
    .input(
      z.object({
        search: z.string().trim().max(80).optional(),
        archived: z.boolean().optional(),
      }),
    )
    .output(listOf(ChatChannel)),
  channel: base
    .route({
      method: 'GET',
      path: '/chat/channels/{id}',
      summary: 'Get a conversation',
      description: 'A channel the caller is in or may join, or their direct conversation',
    })
    .input(ChannelId)
    .output(ChatChannel),
  create: base
    .route({
      method: 'POST',
      path: '/chat/channels',
      successStatus: 201,
      summary: 'Create a channel',
      description:
        'The caller owns it. A channel limited to roles (`allowedRoles`) or with posting `admins` needs chat.manage. 409 TAKEN when the name is taken',
    })
    .input(
      ChatChannelFields.required({ name: true }).extend({
        memberIds: z.array(Id).max(500).default([]),
      }),
    )
    .output(ChatChannel),
  update: base
    .route({
      method: 'PATCH',
      path: '/chat/channels/{id}',
      summary: 'Change a channel',
      description:
        "Its owners and admins rename it and change its topic, who may post and who may find it; `isDefault` makes a public channel the one everyone is in (chat.manage), members joining it the next time they open chat. 409 CHANNEL_ARCHIVED when it's archived",
    })
    .input(
      ChatChannelFields.extend({ id: Id, isDefault: z.literal(true).optional() }).refine(
        someChange,
        'nothing to update',
      ),
    )
    .output(ChatChannel),
  archive: base
    .route({
      method: 'POST',
      path: '/chat/channels/{id}/archive',
      summary: 'Archive or restore a channel',
      description:
        'An archived channel keeps its messages and takes no new ones. 409 DEFAULT_CHANNEL for the default channel',
    })
    .input(ChannelId.extend({ archived: z.boolean() }))
    .output(ChatChannel),
  remove: base
    .route({
      method: 'DELETE',
      path: '/chat/channels/{id}',
      summary: 'Delete a channel',
      description:
        'Deletes a channel and every message in it (its owners, or chat.manage). 409 DEFAULT_CHANNEL for the default channel',
    })
    .input(ChannelId)
    .output(ok),
  openDirect: base
    .route({
      method: 'POST',
      path: '/chat/direct',
      summary: 'Open a direct conversation',
      description:
        'The conversation between the caller and these people (members or AI employees), made the first time. One person: a direct conversation; two to eight: a group',
    })
    .input(z.object({ userIds: z.array(Id).min(1).max(8) }))
    .output(ChatChannel),
  join: base
    .route({
      method: 'POST',
      path: '/chat/channels/{id}/join',
      summary: 'Join a channel',
      description: 'Join a public channel the caller may see',
    })
    .input(ChannelId)
    .output(ChatChannel),
  leave: base
    .route({
      method: 'POST',
      path: '/chat/channels/{id}/leave',
      summary: 'Leave a channel',
      description:
        "409 DEFAULT_CHANNEL for the default channel; a channel's last owner hands it on first (400 INVALID_INPUT)",
    })
    .input(ChannelId)
    .output(ok),
  members: base
    .route({
      method: 'GET',
      path: '/chat/channels/{id}/members',
      summary: 'List the people in a conversation',
      description: 'Owners first, then by name',
    })
    .input(ChannelId)
    .output(listOf(ChatChannelMember)),
  addMembers: base
    .route({
      method: 'POST',
      path: '/chat/channels/{id}/members',
      summary: 'Add people to a channel',
      description:
        "Its owners and admins add members and AI employees; anyone in a public channel may add people its roles allow. 409 CHANNEL_ARCHIVED when it's archived",
    })
    .input(ChannelId.extend({ userIds: z.array(Id).min(1).max(500) }))
    .output(listOf(ChatChannelMember)),
  updateMember: base
    .route({
      method: 'PATCH',
      path: '/chat/channels/{id}/members/{userId}',
      summary: "Change someone's role in a channel",
      description: 'Owners make admins and owners; a channel keeps at least one owner',
    })
    .input(ChannelId.extend({ userId: Id, role: ChatMemberRole }))
    .output(ChatChannelMember),
  removeMember: base
    .route({
      method: 'DELETE',
      path: '/chat/channels/{id}/members/{userId}',
      summary: 'Remove someone from a channel',
      description:
        'Owners and admins remove members; only owners remove an admin. 409 DEFAULT_CHANNEL for the default channel',
    })
    .input(ChannelId.extend({ userId: Id }))
    .output(ok),
  updateMembership: base
    .route({
      method: 'PATCH',
      path: '/chat/channels/{id}/me',
      summary: 'Set how I follow a conversation',
      description:
        'Star it, hide a direct conversation, choose what to be notified of, or file it under one of my categories (null takes it out)',
    })
    .input(
      ChannelId.extend({
        notify: ChatNotifyLevel.optional(),
        starred: z.boolean().optional(),
        hidden: z.boolean().optional(),
        categoryId: Id.nullable().optional(),
      }).refine(someChange, 'nothing to update'),
    )
    .output(ChatChannel),
  markRead: base
    .route({
      method: 'POST',
      path: '/chat/channels/{id}/read',
      summary: 'Mark a conversation read',
      description: 'Up to `at` (default now); a time earlier than the last read marks it unread',
    })
    .input(ChannelId.extend({ at: z.iso.datetime().optional() }))
    .output(z.object({ lastReadAt: isoDate() })),
  typing: base
    .route({
      method: 'POST',
      path: '/chat/channels/{id}/typing',
      summary: "Say I'm typing",
      description:
        "Tells the conversation's other people, for about 6 seconds; nothing is stored. Send it again every 3 seconds while typing goes on, with `threadId` for a reply in that message's thread",
    })
    .input(ChannelId.extend({ threadId: Id.optional() }))
    .output(ok),
  settings: base
    .route({
      method: 'GET',
      path: '/chat/settings',
      summary: "Chat's settings",
      description: 'The AI employees that answer in chat, and how long messages are kept',
    })
    .output(ChatSettings),
  updateSettings: base
    .route({
      method: 'PATCH',
      path: '/chat/settings',
      summary: "Change chat's settings",
      description:
        'Messages older than `retentionDays` (counting a thread from its last reply) are deleted within the hour',
    })
    .input(
      ChatSettingsChanges.refine((value) => Object.keys(value).length > 0, 'nothing to update'),
    )
    .output(ChatSettings),
};
