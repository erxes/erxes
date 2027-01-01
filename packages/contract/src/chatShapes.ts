import { AutomationSchedule } from '@erxes/core-db/automationDefinition';
import {
  CHAT_BRIDGE_DIRECTIONS,
  CHAT_BRIDGE_PROVIDERS,
  CHAT_BRIDGE_STATUSES,
  CHAT_MEMBER_ROLES,
  CHAT_NOTIFY_LEVELS,
  CHAT_POSTING,
  CHAT_VISIBILITIES,
  USER_KINDS,
  USER_STATUSES,
} from '@erxes/core-db/enums';
import { INTEGRATION_SUBSCRIPTION_STATUSES } from '@erxes/core-db/integrationEnums';
import { chatBridges, chatChannels, chatMembers, chatMessages } from '@erxes/core-db/schema';
import { createSelectSchema, createUpdateSchema } from 'drizzle-zod';
import { z } from 'zod';
import { AssistantArtifact } from './assistantParts';
import { CHAT_BODY_MAX } from './chatLimits';
import { Id, isoDate } from './common';

/** The most files an AI employee attaches to one chat answer. */
export const CHAT_ARTIFACTS_MAX = 5;

/** The most parts of the page one message points to. */
export const CHAT_SECTIONS_MAX = 3;

/** The most of a picked part's words a message keeps. */
export const CHAT_SECTION_TEXT_MAX = 2000;

/**
 * A part of an erxes page a member picked and sent: opening it goes to `path` and finds the part
 * by `locator`; `snapshot` (a file id) shows it as it was.
 */
export const ChatSection = z.object({
  id: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(120),
  path: z.string().trim().startsWith('/').max(2000),
  text: z.string().max(CHAT_SECTION_TEXT_MAX),
  snapshot: Id,
  width: z.int().min(1).max(20_000),
  height: z.int().min(1).max(100_000),
  locator: z.object({
    steps: z.array(z.int().min(0).max(10_000)).max(64),
    label: z.string().max(120),
  }),
});

export type ChatSection = z.infer<typeof ChatSection>;

/** A person as chat shows them: a member, or an AI employee (`kind: agent`). */
export const ChatPerson = z.object({
  id: Id,
  name: z.string().nullable(),
  email: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  kind: z.enum(USER_KINDS),
});

export type ChatPerson = z.infer<typeof ChatPerson>;

/** The caller's own place in a conversation. */
export const ChatMembership = createSelectSchema(chatMembers, {
  lastReadAt: isoDate,
  mutedUntil: isoDate,
  clearedAt: isoDate,
  joinedAt: isoDate,
}).pick({
  role: true,
  notify: true,
  lastReadAt: true,
  /** Pinned to the top of the member's list. */
  starred: true,
  /** Put away from the list until a new message. */
  hidden: true,
  /** Marked unread by hand. */
  markedUnread: true,
  /** Silent until then, whatever `notify` says. */
  mutedUntil: true,
  /** The member cleared it for themselves: older messages don't show to them. */
  clearedAt: true,
  categoryId: true,
  joinedAt: true,
});

/** A voice message's length, and how loud it is along the way (0–100). */
export const ChatVoice = z.object({
  seconds: z.number().min(0).max(3600),
  wave: z.array(z.int().min(0).max(100)).max(64),
});

/** The conversation's newest message, as a list shows it under the name. */
export const ChatLastMessage = z.object({
  id: Id,
  userId: Id.nullable(),
  /** Who wrote it: a member, an AI employee or a person in a bridged app. */
  name: z.string().nullable(),
  /** Its first 200 characters. */
  body: z.string(),
  /** Its first file's type (`image/png`), null without files. */
  contentType: z.string().nullable(),
  /** A voice message's length. */
  voiceSeconds: z.number().nullable(),
});

export type ChatLastMessage = z.infer<typeof ChatLastMessage>;

export const ChatChannel = createSelectSchema(chatChannels, {
  id: Id,
  archivedAt: isoDate,
  lastMessageAt: isoDate,
  createdAt: isoDate,
  updatedAt: isoDate,
})
  .pick({
    id: true,
    kind: true,
    name: true,
    topic: true,
    description: true,
    visibility: true,
    posting: true,
    /** Role keys that find and join a public channel; empty: every member. */
    allowedRoles: true,
    isDefault: true,
    /** Its picture, a file id. */
    photoFileId: true,
    createdBy: true,
    archivedAt: true,
    lastMessageAt: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    /** Null when the caller isn't in it (a public channel they may join). */
    membership: ChatMembership.nullable(),
    memberCount: z.int(),
    /** Messages after the caller's last read, and those of them that mention the caller. */
    unreadCount: z.int(),
    mentionCount: z.int(),
    /** A direct or group conversation's other people (up to 9). */
    people: z.array(ChatPerson).max(9),
    /** Null while nobody wrote, or after the caller cleared it. */
    lastMessage: ChatLastMessage.nullable(),
    /** Active bridges to other apps. */
    bridges: z.array(z.enum(CHAT_BRIDGE_PROVIDERS)),
    /** The caller may change it, add and remove people, and bridge it. */
    canManage: z.boolean(),
    /** The caller may write top-level messages in it. */
    canPost: z.boolean(),
    /** The assistant thread an AI employee answers the caller's direct chat in, once it did. */
    assistantThreadId: z.string().nullable(),
  });

export type ChatChannel = z.infer<typeof ChatChannel>;

const nameRule = (name: z.ZodString) =>
  name
    .trim()
    .min(1)
    .max(80)
    .regex(/^[^\s#@][^#@]*$/, 'no # or @, and not starting with a space');

export const ChatGroupName = nameRule(z.string());

export const ChatChannelFields = createUpdateSchema(chatChannels, {
  name: nameRule,
  topic: (topic) => topic.trim().max(250),
  description: (description) => description.trim().max(1000),
  allowedRoles: () => z.array(z.string().trim().min(1).max(64)).max(50),
  photoFileId: () => Id.nullable(),
}).pick({
  name: true,
  topic: true,
  description: true,
  photoFileId: true,
  visibility: true,
  posting: true,
  allowedRoles: true,
});

export const ChatMember = createSelectSchema(chatMembers, {
  lastReadAt: isoDate,
  joinedAt: isoDate,
}).pick({
  userId: true,
  role: true,
  /** How far they have read: messages up to then are seen. */
  lastReadAt: true,
  joinedAt: true,
});

export const ChatChannelMember = ChatMember.extend({
  person: ChatPerson,
  /** Only active people can be mentioned. */
  status: z.enum(USER_STATUSES),
});

export type ChatChannelMember = z.infer<typeof ChatChannelMember>;

export const ChatReaction = z.object({ emoji: z.string(), userIds: z.array(Id) });

/** The message another one answers, as its quote shows. */
export const ChatQuote = z.object({
  id: Id,
  userId: Id.nullable(),
  name: z.string().nullable(),
  /** Its first 200 characters; empty once deleted. */
  body: z.string(),
  contentType: z.string().nullable(),
  voiceSeconds: z.number().nullable(),
  deleted: z.boolean(),
});

export type ChatQuote = z.infer<typeof ChatQuote>;

/** A file or link someone shared in a conversation. */
export const ChatSharedItem = z.object({
  id: z.string(),
  messageId: Id,
  userId: Id.nullable(),
  /** The file; null for a link. */
  fileId: Id.nullable(),
  /** The file's name, or the link's address. */
  name: z.string(),
  contentType: z.string().nullable(),
  /** Bytes. */
  size: z.int().nullable(),
  /** How long a voice message is and its waveform; null for anything else. */
  voice: ChatVoice.nullable(),
  createdAt: isoDate(),
});

export type ChatSharedItem = z.infer<typeof ChatSharedItem>;

export const ChatMessage = createSelectSchema(chatMessages, {
  id: Id,
  lastReplyAt: isoDate,
  pinnedAt: isoDate,
  editedAt: isoDate,
  deletedAt: isoDate,
  createdAt: isoDate,
  author: () => z.object({ name: z.string(), avatarUrl: z.string().optional() }).nullable(),
  artifacts: () => z.array(AssistantArtifact).max(CHAT_ARTIFACTS_MAX),
  sections: () => z.array(ChatSection).max(CHAT_SECTIONS_MAX),
  voice: () => ChatVoice.nullable(),
})
  .pick({
    id: true,
    channelId: true,
    /** The thread's first message, for a reply. */
    threadId: true,
    userId: true,
    kind: true,
    /** Where it was written: `erxes`, or the bridged app it came from. */
    source: true,
    /** Who wrote a message that came over a bridge. */
    author: true,
    /** The AI workflow that posted this message, and its name when it ran. */
    automationId: true,
    automationName: true,
    body: true,
    mentions: true,
    fileIds: true,
    /** The reports, tables and documents an AI employee made with its answer. */
    artifacts: true,
    /** The parts of erxes pages it points to. */
    sections: true,
    /** Set on a voice message, whose sound is its first file. */
    voice: true,
    replyToId: true,
    replyCount: true,
    lastReplyAt: true,
    pinnedAt: true,
    pinnedBy: true,
    editedAt: true,
    deletedAt: true,
    createdAt: true,
  })
  .extend({
    /** An AI employee's answer, as the `<thread>:<entry>` that wrote it: its steps are there. */
    answerId: z.string().nullable(),
    /** The member or AI employee who wrote it (null for a bridged or system message). */
    person: ChatPerson.nullable(),
    /** The schedule set on the automation that posted this message, when it runs on a schedule. */
    automationSchedule: AutomationSchedule.nullable(),
    /** The message it answers, quoted. */
    replyTo: ChatQuote.nullable(),
    reactions: z.array(ChatReaction),
    /** The latest people who replied in its thread (up to 5). */
    repliers: z.array(ChatPerson).max(5),
  });

export type ChatMessage = z.infer<typeof ChatMessage>;

export const ChatMessageBody = z.string().trim().min(1).max(CHAT_BODY_MAX);

export const ChatBridge = createSelectSchema(chatBridges, {
  id: Id,
  lastDeliveredAt: isoDate,
  lastReceivedAt: isoDate,
  createdAt: isoDate,
  updatedAt: isoDate,
})
  .pick({
    id: true,
    channelId: true,
    provider: true,
    connectionId: true,
    name: true,
    direction: true,
    status: true,
    externalChannelId: true,
    lastError: true,
    lastDeliveredAt: true,
    lastReceivedAt: true,
    createdBy: true,
    createdAt: true,
    updatedAt: true,
  })
  .extend({
    /** The connection's name in Settings › Integrations. */
    connectionName: z.string(),
    channelName: z.string().nullable(),
    /**
     * How messages come in: the connection's subscription is being set up (`syncing`), works
     * (`listening`), or the app refused it (`broken`, `inboundError` says why); null while the
     * bridge only sends.
     */
    inboundStatus: z.enum(INTEGRATION_SUBSCRIPTION_STATUSES).nullable(),
    inboundError: z.string().nullable(),
    /**
     * Where the app posts its messages, for the apps where the member pastes it (Slack's Event
     * Subscriptions, a webhook app's outgoing webhook); null for the rest, which core points.
     */
    inboundUrl: z.string().nullable(),
  });

export type ChatBridge = z.infer<typeof ChatBridge>;

export const ChatBridgeInput = z.object({
  /** One of the organisation's Slack, Discord, Telegram or Webhook connections. */
  connectionId: Id,
  name: z.string().trim().min(1).max(80),
  direction: z.enum(CHAT_BRIDGE_DIRECTIONS).default('both'),
  /** The app's channel or chat; a Webhook connection has none (it is one channel). */
  externalChannelId: z.string().trim().min(1).max(200).optional(),
});

export const ChatBridgeChanges = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  direction: z.enum(CHAT_BRIDGE_DIRECTIONS).optional(),
  status: z.enum(CHAT_BRIDGE_STATUSES).exclude(['failing']).optional(),
  externalChannelId: z.string().trim().min(1).max(200).optional(),
});

/** A connection a channel can be bridged through. */
export const ChatBridgeConnection = z.object({
  id: Id,
  provider: z.enum(CHAT_BRIDGE_PROVIDERS),
  name: z.string(),
});

export type ChatBridgeConnection = z.infer<typeof ChatBridgeConnection>;

/** Team chat's settings (Settings › Chat). */
export const ChatSettings = z.object({
  /** The AI employees that answer in chat; null: all of them. */
  agentIds: z.array(Id).nullable(),
  /** Days messages are kept; null: forever. */
  retentionDays: z.int().nullable(),
});

export type ChatSettings = z.infer<typeof ChatSettings>;

export const ChatSettingsChanges = z.object({
  agentIds: z.array(Id).max(200).nullable().optional(),
  retentionDays: z.int().min(30).max(3650).nullable().optional(),
});

export const ChatVisibility = z.enum(CHAT_VISIBILITIES);
export const ChatPosting = z.enum(CHAT_POSTING);
export const ChatMemberRole = z.enum(CHAT_MEMBER_ROLES);
export const ChatNotifyLevel = z.enum(CHAT_NOTIFY_LEVELS);
